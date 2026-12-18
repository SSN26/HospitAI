import { Router } from "express";
import { z } from "zod";
import { withTenantContext } from "../../config/prisma.js";
import { recordAuditLog } from "../../lib/audit.js";
import { authenticate, requirePermission, requireTenantScope } from "../../middleware/auth.js";
import { validateBody } from "../../middleware/security.js";
import { broadcastToTenant } from "../../realtime/wsServer.js";

export const inpatientRouter = Router();
inpatientRouter.use(authenticate, requireTenantScope);

inpatientRouter.get("/wards", requirePermission("beds:read"), async (req, res) => {
  const tenantId = req.auth!.tenantId!;
  const wards = await withTenantContext(tenantId, req.auth!.role, (tx) =>
    tx.ward.findMany({
      where: { tenantId },
      include: {
        beds: { orderBy: { bedNumber: "asc" } },
        admissions: {
          where: { status: { in: ["ADMITTED", "DISCHARGE_PLANNED"] } },
          include: { patient: { select: { id: true, mrn: true, firstName: true, lastName: true } } },
        },
      },
      orderBy: { name: "asc" },
    })
  );
  res.json({ wards });
});

inpatientRouter.post(
  "/admissions",
  requirePermission("admissions:manage"),
  validateBody(
    z.object({
      patientId: z.string().uuid(),
      wardId: z.string().uuid(),
      bedId: z.string().uuid(),
      admissionReason: z.string().min(3),
      plannedDischAt: z.string().optional(),
    })
  ),
  async (req, res) => {
    const tenantId = req.auth!.tenantId!;
    const admission = await withTenantContext(tenantId, req.auth!.role, async (tx) => {
      const bed = await tx.bed.findFirst({ where: { id: req.body.bedId, tenantId, wardId: req.body.wardId } });
      if (!bed || bed.status !== "AVAILABLE") {
        throw Object.assign(new Error("Selected bed is not available"), { status: 409 });
      }
      await tx.bed.update({ where: { id: bed.id }, data: { status: "OCCUPIED" } });
      return tx.admission.create({
        data: {
          tenantId,
          patientId: req.body.patientId,
          wardId: req.body.wardId,
          bedId: req.body.bedId,
          admittingDocId: req.auth!.userId,
          admissionReason: req.body.admissionReason,
          plannedDischAt: req.body.plannedDischAt ? new Date(req.body.plannedDischAt) : null,
        },
        include: { patient: true, ward: true, bed: true },
      });
    });

    await recordAuditLog({
      tenantId,
      actorId: req.auth!.userId,
      actorRole: req.auth!.role,
      action: "PATIENT_ADMITTED",
      resourceType: "Admission",
      resourceId: admission.id,
    });
    broadcastToTenant(tenantId, "BED_OCCUPANCY_CHANGED", { wardId: admission.wardId, bedId: admission.bedId, status: "OCCUPIED" });
    res.status(201).json({ admission });
  }
);

inpatientRouter.post(
  "/admissions/:admissionId/transfer",
  requirePermission("beds:manage"),
  validateBody(z.object({ toBedId: z.string().uuid(), reason: z.string().optional() })),
  async (req, res) => {
    const tenantId = req.auth!.tenantId!;
    const admissionId = String(req.params.admissionId);
    const updated = await withTenantContext(tenantId, req.auth!.role, async (tx) => {
      const admission = await tx.admission.findFirst({ where: { id: admissionId, tenantId } });
      if (!admission) throw Object.assign(new Error("Admission not found"), { status: 404 });
      const targetBed = await tx.bed.findFirst({ where: { id: req.body.toBedId, tenantId } });
      if (!targetBed || targetBed.status !== "AVAILABLE") {
        throw Object.assign(new Error("Target bed is not available"), { status: 409 });
      }
      await tx.bed.update({ where: { id: admission.bedId }, data: { status: "CLEANING" } });
      await tx.bed.update({ where: { id: targetBed.id }, data: { status: "OCCUPIED" } });
      await tx.bedTransfer.create({
        data: {
          tenantId,
          admissionId,
          fromBedId: admission.bedId,
          toBedId: targetBed.id,
          transferredBy: req.auth!.userId,
          reason: req.body.reason,
        },
      });
      return tx.admission.update({
        where: { id: admissionId },
        data: { wardId: targetBed.wardId, bedId: targetBed.id, status: "TRANSFERRED" },
      });
    });
    broadcastToTenant(tenantId, "BED_OCCUPANCY_CHANGED", { admissionId: updated.id });
    res.json({ admission: updated });
  }
);

inpatientRouter.post(
  "/admissions/:admissionId/discharge",
  requirePermission("admissions:manage"),
  validateBody(
    z.object({
      finalDiagnosis: z.string().min(2),
      hospitalCourse: z.string().min(3),
      dischargeMeds: z.string().optional(),
      followUpPlan: z.string().optional(),
      conditionAtDisch: z.string().default("STABLE"),
    })
  ),
  async (req, res) => {
    const tenantId = req.auth!.tenantId!;
    const admissionId = String(req.params.admissionId);
    const result = await withTenantContext(tenantId, req.auth!.role, async (tx) => {
      const admission = await tx.admission.findFirst({ where: { id: admissionId, tenantId } });
      if (!admission) throw Object.assign(new Error("Admission not found"), { status: 404 });
      await tx.bed.update({ where: { id: admission.bedId }, data: { status: "CLEANING" } });
      const updated = await tx.admission.update({
        where: { id: admissionId },
        data: { status: "DISCHARGED", dischargedAt: new Date() },
      });
      const summary = await tx.dischargeSummary.create({
        data: {
          tenantId,
          patientId: admission.patientId,
          admissionId,
          authorId: req.auth!.userId,
          finalDiagnosis: req.body.finalDiagnosis,
          hospitalCourse: req.body.hospitalCourse,
          dischargeMeds: req.body.dischargeMeds,
          followUpPlan: req.body.followUpPlan,
          conditionAtDisch: req.body.conditionAtDisch,
        },
      });
      return { updated, summary };
    });
    broadcastToTenant(tenantId, "BED_OCCUPANCY_CHANGED", { admissionId });
    res.json(result);
  }
);

inpatientRouter.post("/beds/:bedId/mark-cleaned", requirePermission("beds:manage"), async (req, res) => {
  const tenantId = req.auth!.tenantId!;
  const bedId = String(req.params.bedId);
  const bed = await withTenantContext(tenantId, req.auth!.role, async (tx) => {
    await tx.bedCleaningLog.create({
      data: { tenantId, bedId, cleanedById: req.auth!.userId },
    });
    return tx.bed.update({
      where: { id: bedId, tenantId },
      data: { status: "AVAILABLE", lastCleanedAt: new Date() },
    });
  });
  broadcastToTenant(tenantId, "BED_OCCUPANCY_CHANGED", { bedId: bed.id, status: "AVAILABLE" });
  res.json({ bed });
});
