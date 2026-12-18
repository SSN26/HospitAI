import { Router } from "express";
import { z } from "zod";
import { withTenantContext } from "../../config/prisma.js";
import { recordAuditLog } from "../../lib/audit.js";
import { authenticate, requirePermission, requireTenantScope } from "../../middleware/auth.js";
import { validateBody } from "../../middleware/security.js";
import { broadcastToTenant } from "../../realtime/wsServer.js";

export const labRouter = Router();
labRouter.use(authenticate, requireTenantScope);

labRouter.get("/catalog", requirePermission("patients:read"), async (req, res) => {
  const tenantId = req.auth!.tenantId!;
  const catalog = await withTenantContext(tenantId, req.auth!.role, (tx) =>
    tx.labTestCatalog.findMany({ where: { tenantId, isActive: true }, orderBy: { name: "asc" } })
  );
  res.json({ catalog });
});

labRouter.get("/requests", requirePermission("patients:read"), async (req, res) => {
  const tenantId = req.auth!.tenantId!;
  const requests = await withTenantContext(tenantId, req.auth!.role, (tx) =>
    tx.labRequest.findMany({
      where: { tenantId },
      include: {
        patient: { select: { id: true, mrn: true, firstName: true, lastName: true } },
        testCatalog: true,
        sample: true,
        result: true,
      },
      orderBy: { requestedAt: "desc" },
      take: 100,
    })
  );
  res.json({ requests });
});

labRouter.post(
  "/requests",
  requirePermission("lab:order"),
  validateBody(
    z.object({
      patientId: z.string().uuid(),
      consultationId: z.string().uuid().optional(),
      testCatalogId: z.string().uuid(),
      priority: z.enum(["EMERGENCY", "URGENT", "HIGH", "NORMAL", "LOW"]).default("NORMAL"),
      clinicalNotes: z.string().optional(),
    })
  ),
  async (req, res) => {
    const tenantId = req.auth!.tenantId!;
    const request = await withTenantContext(tenantId, req.auth!.role, (tx) =>
      tx.labRequest.create({
        data: { tenantId, orderedById: req.auth!.userId, ...req.body },
        include: { testCatalog: true, patient: true },
      })
    );
    broadcastToTenant(tenantId, "LAB_REQUEST_CREATED", { labRequestId: request.id });
    res.status(201).json({ request });
  }
);

labRouter.post(
  "/requests/:id/collect-sample",
  requirePermission("lab:process"),
  validateBody(z.object({ barcode: z.string().min(4).optional() })),
  async (req, res) => {
    const tenantId = req.auth!.tenantId!;
    const labRequestId = String(req.params.id);
    const barcode = req.body.barcode ?? `LAB-${Date.now().toString().slice(-8)}`;
    const sample = await withTenantContext(tenantId, req.auth!.role, async (tx) => {
      await tx.labRequest.update({ where: { id: labRequestId, tenantId }, data: { status: "SAMPLE_COLLECTED" } });
      return tx.labSample.create({
        data: { tenantId, labRequestId, barcode, collectedById: req.auth!.userId },
      });
    });
    res.status(201).json({ sample });
  }
);

labRouter.post(
  "/requests/:id/result",
  requirePermission("lab:process"),
  validateBody(
    z.object({
      resultValue: z.string().min(1),
      unit: z.string().optional(),
      referenceRange: z.string().optional(),
      isAbnormal: z.boolean().default(false),
      isCritical: z.boolean().default(false),
      interpretation: z.string().optional(),
    })
  ),
  async (req, res) => {
    const tenantId = req.auth!.tenantId!;
    const labRequestId = String(req.params.id);
    const result = await withTenantContext(tenantId, req.auth!.role, async (tx) => {
      await tx.labRequest.update({ where: { id: labRequestId, tenantId }, data: { status: "RESULT_ENTERED" } });
      return tx.labResult.create({
        data: { tenantId, labRequestId, enteredById: req.auth!.userId, ...req.body },
      });
    });
    if (result.isCritical || result.isAbnormal) {
      broadcastToTenant(tenantId, "LAB_ABNORMAL_ALERT", {
        labRequestId,
        isCritical: result.isCritical,
        resultValue: result.resultValue,
      });
    }
    res.status(201).json({ result });
  }
);

labRouter.post("/requests/:id/verify", requirePermission("lab:verify"), async (req, res) => {
  const tenantId = req.auth!.tenantId!;
  const labRequestId = String(req.params.id);
  const releaseToPatient = req.body?.releaseToPatient !== false;
  const now = new Date();
  const updated = await withTenantContext(tenantId, req.auth!.role, async (tx) => {
    await tx.labRequest.update({
      where: { id: labRequestId, tenantId },
      data: { status: releaseToPatient ? "RELEASED" : "VERIFIED", completedAt: now },
    });
    return tx.labResult.update({
      where: { labRequestId },
      data: {
        verifiedById: req.auth!.userId,
        verifiedAt: now,
        ...(releaseToPatient ? { releasedToPatientAt: now } : {}),
      },
    });
  });
  await recordAuditLog({
    tenantId,
    actorId: req.auth!.userId,
    actorRole: req.auth!.role,
    action: "LAB_RESULT_VERIFIED",
    resourceType: "LabResult",
    resourceId: updated.id,
  });
  res.json({ result: updated });
});

labRouter.get("/inventory", requirePermission("lab:inventory:manage"), async (req, res) => {
  const tenantId = req.auth!.tenantId!;
  const items = await withTenantContext(tenantId, req.auth!.role, (tx) =>
    tx.labInventoryItem.findMany({ where: { tenantId }, orderBy: { name: "asc" } })
  );
  res.json({ items });
});
