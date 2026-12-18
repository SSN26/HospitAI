import { Router } from "express";
import { z } from "zod";
import { withTenantContext } from "../../config/prisma.js";
import { authenticate, requirePermission, requireTenantScope } from "../../middleware/auth.js";
import { validateBody } from "../../middleware/security.js";

export const radiologyRouter = Router();
radiologyRouter.use(authenticate, requireTenantScope);

radiologyRouter.get("/worklist", requirePermission("patients:read"), async (req, res) => {
  const tenantId = req.auth!.tenantId!;
  const requests = await withTenantContext(tenantId, req.auth!.role, (tx) =>
    tx.radiologyRequest.findMany({
      where: { tenantId },
      include: {
        patient: { select: { id: true, mrn: true, firstName: true, lastName: true } },
        report: true,
      },
      orderBy: { createdAt: "desc" },
      take: 100,
    })
  );
  res.json({
    requests,
    pacsIntegration: {
      configured: Boolean(process.env.PACS_DICOMWEB_URL),
      dicomWebEndpoint: process.env.PACS_DICOMWEB_URL || null,
    },
  });
});

radiologyRouter.post(
  "/requests",
  requirePermission("radiology:order"),
  validateBody(
    z.object({
      patientId: z.string().uuid(),
      consultationId: z.string().uuid().optional(),
      modality: z.enum(["XRAY", "CT", "MRI", "ULTRASOUND", "MAMMOGRAPHY"]),
      bodyPart: z.string().min(2),
      clinicalInfo: z.string().optional(),
      priority: z.enum(["EMERGENCY", "URGENT", "HIGH", "NORMAL", "LOW"]).default("NORMAL"),
      scheduledAt: z.string().optional(),
      price: z.number().nonnegative().default(0),
    })
  ),
  async (req, res) => {
    const tenantId = req.auth!.tenantId!;
    const request = await withTenantContext(tenantId, req.auth!.role, (tx) =>
      tx.radiologyRequest.create({
        data: {
          tenantId,
          patientId: req.body.patientId,
          consultationId: req.body.consultationId,
          orderedById: req.auth!.userId,
          modality: req.body.modality,
          bodyPart: req.body.bodyPart,
          clinicalInfo: req.body.clinicalInfo,
          priority: req.body.priority,
          scheduledAt: req.body.scheduledAt ? new Date(req.body.scheduledAt) : null,
          price: req.body.price,
          status: req.body.scheduledAt ? "SCHEDULED" : "REQUESTED",
        },
      })
    );
    res.status(201).json({ request });
  }
);

radiologyRouter.post(
  "/requests/:id/report",
  requirePermission("radiology:report"),
  validateBody(
    z.object({
      dicomStudyUid: z.string().optional(),
      pacsViewerUrl: z.string().optional(),
      findings: z.string().min(5),
      impression: z.string().min(3),
      verify: z.boolean().default(true),
    })
  ),
  async (req, res) => {
    const tenantId = req.auth!.tenantId!;
    const radiologyRequestId = String(req.params.id);
    const report = await withTenantContext(tenantId, req.auth!.role, async (tx) => {
      await tx.radiologyRequest.update({
        where: { id: radiologyRequestId, tenantId },
        data: { status: req.body.verify ? "VERIFIED" : "REPORT_DRAFT" },
      });
      return tx.radiologyReport.create({
        data: {
          tenantId,
          radiologyRequestId,
          radiologistId: req.auth!.userId,
          dicomStudyUid: req.body.dicomStudyUid ?? `1.2.840.10008.${Date.now()}`,
          pacsViewerUrl: req.body.pacsViewerUrl,
          findings: req.body.findings,
          impression: req.body.impression,
          verifiedAt: req.body.verify ? new Date() : null,
        },
      });
    });
    res.status(201).json({ report });
  }
);
