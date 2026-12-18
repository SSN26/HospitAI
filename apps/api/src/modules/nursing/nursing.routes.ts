import { Router } from "express";
import { z } from "zod";
import { withTenantContext } from "../../config/prisma.js";
import { authenticate, requirePermission, requireTenantScope } from "../../middleware/auth.js";
import { validateBody } from "../../middleware/security.js";
import { broadcastToTenant } from "../../realtime/wsServer.js";

export const nursingRouter = Router();
nursingRouter.use(authenticate, requireTenantScope);

nursingRouter.get("/station-board", requirePermission("nursing:read"), async (req, res) => {
  const tenantId = req.auth!.tenantId!;
  const [assessments, observations, escalations, handovers, admissions] = await withTenantContext(
    tenantId,
    req.auth!.role,
    (tx) =>
      Promise.all([
        tx.nursingAssessment.findMany({
          where: { tenantId },
          include: { patient: { select: { id: true, mrn: true, firstName: true, lastName: true } } },
          orderBy: { assessedAt: "desc" },
          take: 30,
        }),
        tx.observationSchedule.findMany({
          where: { tenantId, status: "PENDING" },
          include: { patient: { select: { id: true, mrn: true, firstName: true, lastName: true } } },
          orderBy: { nextDueAt: "asc" },
          take: 30,
        }),
        tx.nursingEscalation.findMany({
          where: { tenantId, status: { in: ["OPEN", "ACKNOWLEDGED"] } },
          include: { patient: { select: { id: true, mrn: true, firstName: true, lastName: true } } },
          orderBy: { createdAt: "desc" },
        }),
        tx.shiftHandover.findMany({
          where: { tenantId },
          include: { ward: { select: { id: true, name: true } } },
          orderBy: { createdAt: "desc" },
          take: 10,
        }),
        tx.admission.findMany({
          where: { tenantId, status: "ADMITTED" },
          include: {
            patient: { select: { id: true, mrn: true, firstName: true, lastName: true } },
            ward: true,
            bed: true,
          },
        }),
      ])
  );
  res.json({ assessments, observations, escalations, handovers, admissions });
});

nursingRouter.post(
  "/assessments",
  requirePermission("nursing:write"),
  validateBody(
    z.object({
      patientId: z.string().uuid(),
      admissionId: z.string().uuid().optional(),
      triageCategory: z.enum(["RED", "ORANGE", "YELLOW", "GREEN"]).default("GREEN"),
      mobilityStatus: z.string().optional(),
      fallRiskScore: z.number().int().min(0).max(10).default(0),
      notes: z.string().min(2),
    })
  ),
  async (req, res) => {
    const tenantId = req.auth!.tenantId!;
    const assessment = await withTenantContext(tenantId, req.auth!.role, (tx) =>
      tx.nursingAssessment.create({
        data: { tenantId, nurseId: req.auth!.userId, ...req.body },
      })
    );
    res.status(201).json({ assessment });
  }
);

nursingRouter.post(
  "/mar",
  requirePermission("nursing:mar:administer"),
  validateBody(
    z.object({
      patientId: z.string().uuid(),
      admissionId: z.string().uuid().optional(),
      medicineName: z.string().min(1),
      dosage: z.string().min(1),
      route: z.string().default("ORAL"),
      status: z.enum(["SCHEDULED", "GIVEN", "MISSED", "REFUSED"]).default("GIVEN"),
      notes: z.string().optional(),
    })
  ),
  async (req, res) => {
    const tenantId = req.auth!.tenantId!;
    const mar = await withTenantContext(tenantId, req.auth!.role, (tx) =>
      tx.medicationAdministration.create({
        data: {
          tenantId,
          nurseId: req.auth!.userId,
          scheduledAt: new Date(),
          administeredAt: req.body.status === "GIVEN" ? new Date() : null,
          ...req.body,
        },
      })
    );
    res.status(201).json({ mar });
  }
);

nursingRouter.post(
  "/handovers",
  requirePermission("nursing:handover"),
  validateBody(
    z.object({
      wardId: z.string().uuid(),
      summary: z.string().min(5),
      criticalAlerts: z.string().optional(),
    })
  ),
  async (req, res) => {
    const tenantId = req.auth!.tenantId!;
    const handover = await withTenantContext(tenantId, req.auth!.role, (tx) =>
      tx.shiftHandover.create({
        data: {
          tenantId,
          wardId: req.body.wardId,
          fromNurseId: req.auth!.userId,
          shiftDate: new Date(),
          summary: req.body.summary,
          criticalAlerts: req.body.criticalAlerts,
        },
      })
    );
    res.status(201).json({ handover });
  }
);

nursingRouter.post(
  "/escalations",
  requirePermission("nursing:escalate"),
  validateBody(
    z.object({
      patientId: z.string().uuid(),
      severity: z.enum(["MEDIUM", "HIGH", "CRITICAL"]).default("HIGH"),
      reason: z.string().min(3),
    })
  ),
  async (req, res) => {
    const tenantId = req.auth!.tenantId!;
    const escalation = await withTenantContext(tenantId, req.auth!.role, (tx) =>
      tx.nursingEscalation.create({
        data: {
          tenantId,
          patientId: req.body.patientId,
          raisedById: req.auth!.userId,
          severity: req.body.severity,
          reason: req.body.reason,
        },
      })
    );
    broadcastToTenant(tenantId, "CLINICAL_ESCALATION", { escalation });
    res.status(201).json({ escalation });
  }
);
