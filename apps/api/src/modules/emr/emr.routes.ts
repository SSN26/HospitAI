import { Router } from "express";
import { z } from "zod";
import { withTenantContext } from "../../config/prisma.js";
import { recordAuditLog, recordDataAccess } from "../../lib/audit.js";
import { authenticate, requirePermission, requireTenantScope } from "../../middleware/auth.js";
import { validateBody } from "../../middleware/security.js";

export const emrRouter = Router();
emrRouter.use(authenticate, requireTenantScope);

emrRouter.get("/patients/:patientId/chart", requirePermission("emr:read"), async (req, res) => {
  const tenantId = req.auth!.tenantId!;
  const patientId = String(req.params.patientId);

  const chart = await withTenantContext(tenantId, req.auth!.role, async (tx) => {
    const patient = await tx.patient.findFirst({
      where: { id: patientId, tenantId },
      include: { allergies: true, conditions: true },
    });
    if (!patient) return null;

    const [consultations, notes, vitals, diagnoses, prescriptions, labRequests, radiologyRequests, certificates, referrals] =
      await Promise.all([
        tx.consultation.findMany({
          where: { tenantId, patientId },
          include: { doctor: { select: { firstName: true, lastName: true, specialty: true } }, diagnoses: true },
          orderBy: { createdAt: "desc" },
        }),
        tx.clinicalNote.findMany({
          where: { tenantId, patientId },
          include: { versions: { orderBy: { versionNumber: "desc" } } },
          orderBy: { updatedAt: "desc" },
        }),
        tx.vitalSign.findMany({ where: { tenantId, patientId }, orderBy: { recordedAt: "desc" }, take: 30 }),
        tx.diagnosis.findMany({ where: { tenantId, patientId }, orderBy: { createdAt: "desc" } }),
        tx.prescription.findMany({
          where: { tenantId, patientId },
          include: { items: true },
          orderBy: { createdAt: "desc" },
        }),
        tx.labRequest.findMany({
          where: { tenantId, patientId },
          include: { testCatalog: true, result: true },
          orderBy: { requestedAt: "desc" },
        }),
        tx.radiologyRequest.findMany({
          where: { tenantId, patientId },
          include: { report: true },
          orderBy: { createdAt: "desc" },
        }),
        tx.medicalCertificate.findMany({ where: { tenantId, patientId }, orderBy: { createdAt: "desc" } }),
        tx.referralLetter.findMany({ where: { tenantId, patientId }, orderBy: { createdAt: "desc" } }),
      ]);

    return {
      patient,
      consultations,
      notes,
      vitals,
      diagnoses,
      prescriptions,
      labRequests,
      radiologyRequests,
      certificates,
      referrals,
    };
  });

  if (!chart) {
    res.status(404).json({ error: "Patient chart not found" });
    return;
  }

  await recordDataAccess({
    tenantId,
    userId: req.auth!.userId,
    patientId,
    resource: "EMR_FULL_CHART",
    ipAddress: req.ip,
  });

  res.json(chart);
});

emrRouter.post(
  "/consultations",
  requirePermission("clinical:consult"),
  validateBody(
    z.object({
      patientId: z.string().uuid(),
      departmentId: z.string().uuid().optional(),
      appointmentId: z.string().uuid().optional(),
      chiefComplaint: z.string().min(2),
      historyPresent: z.string().optional(),
      examinationNotes: z.string().optional(),
      assessment: z.string().optional(),
      treatmentPlan: z.string().optional(),
      followUpDate: z.string().optional(),
    })
  ),
  async (req, res) => {
    const tenantId = req.auth!.tenantId!;
    const consultation = await withTenantContext(tenantId, req.auth!.role, (tx) =>
      tx.consultation.create({
        data: {
          tenantId,
          patientId: req.body.patientId,
          doctorId: req.auth!.userId,
          departmentId: req.body.departmentId,
          appointmentId: req.body.appointmentId,
          chiefComplaint: req.body.chiefComplaint,
          historyPresent: req.body.historyPresent,
          examinationNotes: req.body.examinationNotes,
          assessment: req.body.assessment,
          treatmentPlan: req.body.treatmentPlan,
          followUpDate: req.body.followUpDate ? new Date(req.body.followUpDate) : null,
        },
      })
    );

    await recordAuditLog({
      tenantId,
      actorId: req.auth!.userId,
      actorRole: req.auth!.role,
      action: "CONSULTATION_CREATED",
      resourceType: "Consultation",
      resourceId: consultation.id,
    });
    res.status(201).json({ consultation });
  }
);

// Clinical Notes with Immutable Version History
emrRouter.post(
  "/notes",
  requirePermission("emr:write"),
  validateBody(
    z.object({
      patientId: z.string().uuid(),
      consultationId: z.string().uuid().optional(),
      noteType: z.string().default("SOAP"),
      title: z.string().min(2),
      content: z.string().min(2),
    })
  ),
  async (req, res) => {
    const tenantId = req.auth!.tenantId!;
    const note = await withTenantContext(tenantId, req.auth!.role, async (tx) => {
      const created = await tx.clinicalNote.create({
        data: {
          tenantId,
          patientId: req.body.patientId,
          consultationId: req.body.consultationId,
          authorId: req.auth!.userId,
          noteType: req.body.noteType,
          title: req.body.title,
          content: req.body.content,
          currentVersion: 1,
        },
      });
      await tx.clinicalNoteVersion.create({
        data: {
          tenantId,
          clinicalNoteId: created.id,
          versionNumber: 1,
          content: req.body.content,
          editedById: req.auth!.userId,
          changeReason: "Initial creation",
        },
      });
      return created;
    });
    res.status(201).json({ note });
  }
);

emrRouter.patch(
  "/notes/:noteId",
  requirePermission("emr:write"),
  validateBody(z.object({ content: z.string().min(2), changeReason: z.string().min(2) })),
  async (req, res) => {
    const tenantId = req.auth!.tenantId!;
    const noteId = String(req.params.noteId);
    const updated = await withTenantContext(tenantId, req.auth!.role, async (tx) => {
      const existing = await tx.clinicalNote.findFirst({ where: { id: noteId, tenantId } });
      if (!existing) return null;
      const nextVersion = existing.currentVersion + 1;
      await tx.clinicalNoteVersion.create({
        data: {
          tenantId,
          clinicalNoteId: noteId,
          versionNumber: nextVersion,
          content: req.body.content,
          editedById: req.auth!.userId,
          changeReason: req.body.changeReason,
        },
      });
      return tx.clinicalNote.update({
        where: { id: noteId },
        data: { content: req.body.content, currentVersion: nextVersion },
        include: { versions: { orderBy: { versionNumber: "desc" } } },
      });
    });
    if (!updated) {
      res.status(404).json({ error: "Clinical note not found" });
      return;
    }
    res.json({ note: updated });
  }
);

emrRouter.post(
  "/diagnoses",
  requirePermission("clinical:diagnose"),
  validateBody(
    z.object({
      patientId: z.string().uuid(),
      consultationId: z.string().uuid(),
      icd10Code: z.string().min(2),
      snomedCode: z.string().optional(),
      description: z.string().min(2),
      isPrimary: z.boolean().default(false),
      certainty: z.enum(["PROVISIONAL", "DIFFERENTIAL", "CONFIRMED"]).default("CONFIRMED"),
    })
  ),
  async (req, res) => {
    const tenantId = req.auth!.tenantId!;
    const diagnosis = await withTenantContext(tenantId, req.auth!.role, (tx) =>
      tx.diagnosis.create({
        data: {
          tenantId,
          patientId: req.body.patientId,
          consultationId: req.body.consultationId,
          icd10Code: req.body.icd10Code,
          snomedCode: req.body.snomedCode,
          description: req.body.description,
          isPrimary: req.body.isPrimary,
          certainty: req.body.certainty,
          recordedById: req.auth!.userId,
        },
      })
    );
    res.status(201).json({ diagnosis });
  }
);

emrRouter.post(
  "/prescriptions",
  requirePermission("clinical:prescribe"),
  validateBody(
    z.object({
      patientId: z.string().uuid(),
      consultationId: z.string().uuid().optional(),
      notes: z.string().optional(),
      items: z
        .array(
          z.object({
            medicineId: z.string().uuid().optional(),
            drugName: z.string().min(1),
            dosage: z.string().min(1),
            frequency: z.string().min(1),
            route: z.string().default("ORAL"),
            durationDays: z.number().int().positive(),
            quantity: z.number().int().positive(),
            instructions: z.string().optional(),
          })
        )
        .min(1),
    })
  ),
  async (req, res) => {
    const tenantId = req.auth!.tenantId!;
    const prescription = await withTenantContext(tenantId, req.auth!.role, (tx) =>
      tx.prescription.create({
        data: {
          tenantId,
          patientId: req.body.patientId,
          consultationId: req.body.consultationId,
          prescriberId: req.auth!.userId,
          notes: req.body.notes,
          items: {
            create: req.body.items.map((item: any) => ({ tenantId, ...item })),
          },
        },
        include: { items: true },
      })
    );
    await recordAuditLog({
      tenantId,
      actorId: req.auth!.userId,
      actorRole: req.auth!.role,
      action: "PRESCRIPTION_ISSUED",
      resourceType: "Prescription",
      resourceId: prescription.id,
    });
    res.status(201).json({ prescription });
  }
);

emrRouter.post(
  "/vitals",
  requirePermission("emr:read"),
  validateBody(
    z.object({
      patientId: z.string().uuid(),
      consultationId: z.string().uuid().optional(),
      admissionId: z.string().uuid().optional(),
      temperatureC: z.number().optional(),
      systolicBp: z.number().int().optional(),
      diastolicBp: z.number().int().optional(),
      heartRateBpm: z.number().int().optional(),
      respiratoryRate: z.number().int().optional(),
      spo2Percent: z.number().optional(),
      weightKg: z.number().optional(),
      heightCm: z.number().optional(),
      bloodGlucoseMmol: z.number().optional(),
      painScore: z.number().int().min(0).max(10).optional(),
      notes: z.string().optional(),
    })
  ),
  async (req, res) => {
    const tenantId = req.auth!.tenantId!;
    const vital = await withTenantContext(tenantId, req.auth!.role, (tx) =>
      tx.vitalSign.create({
        data: { tenantId, recordedById: req.auth!.userId, ...req.body },
      })
    );
    res.status(201).json({ vital });
  }
);

emrRouter.post(
  "/certificates",
  requirePermission("clinical:consult"),
  validateBody(
    z.object({
      patientId: z.string().uuid(),
      consultationId: z.string().uuid().optional(),
      fitForWork: z.boolean().default(false),
      unfitFromDate: z.string(),
      unfitToDate: z.string(),
      recommendations: z.string().optional(),
    })
  ),
  async (req, res) => {
    const tenantId = req.auth!.tenantId!;
    const certificateNo = `MC-${Date.now().toString().slice(-7)}`;
    const certificate = await withTenantContext(tenantId, req.auth!.role, (tx) =>
      tx.medicalCertificate.create({
        data: {
          tenantId,
          patientId: req.body.patientId,
          consultationId: req.body.consultationId,
          issuedById: req.auth!.userId,
          certificateNo,
          fitForWork: req.body.fitForWork,
          unfitFromDate: new Date(req.body.unfitFromDate),
          unfitToDate: new Date(req.body.unfitToDate),
          recommendations: req.body.recommendations,
        },
      })
    );
    res.status(201).json({ certificate });
  }
);

emrRouter.post(
  "/referrals",
  requirePermission("clinical:refer"),
  validateBody(
    z.object({
      patientId: z.string().uuid(),
      consultationId: z.string().uuid().optional(),
      targetSpecialty: z.string().min(2),
      targetFacility: z.string().optional(),
      urgency: z.enum(["ROUTINE", "URGENT", "EMERGENCY"]).default("ROUTINE"),
      clinicalReason: z.string().min(3),
    })
  ),
  async (req, res) => {
    const tenantId = req.auth!.tenantId!;
    const referral = await withTenantContext(tenantId, req.auth!.role, (tx) =>
      tx.referralLetter.create({
        data: { tenantId, referredById: req.auth!.userId, ...req.body },
      })
    );
    res.status(201).json({ referral });
  }
);

// HL7 FHIR R4 Bundle Export for Patient Record
emrRouter.get("/patients/:patientId/fhir-bundle", requirePermission("clinical:fhir:export"), async (req, res) => {
  const tenantId = req.auth!.tenantId!;
  const patientId = String(req.params.patientId);
  const data = await withTenantContext(tenantId, req.auth!.role, async (tx) => {
    const patient = await tx.patient.findFirst({ where: { id: patientId, tenantId } });
    if (!patient) return null;
    const [diagnoses, vitals, allergies] = await Promise.all([
      tx.diagnosis.findMany({ where: { tenantId, patientId } }),
      tx.vitalSign.findMany({ where: { tenantId, patientId }, orderBy: { recordedAt: "desc" }, take: 10 }),
      tx.patientAllergy.findMany({ where: { tenantId, patientId } }),
    ]);
    return { patient, diagnoses, vitals, allergies };
  });
  if (!data) {
    res.status(404).json({ error: "Patient not found" });
    return;
  }

  res.json({
    resourceType: "Bundle",
    type: "collection",
    timestamp: new Date().toISOString(),
    entry: [
      {
        resource: {
          resourceType: "Patient",
          id: data.patient.id,
          name: [{ family: data.patient.lastName, given: [data.patient.firstName] }],
          gender: data.patient.gender.toLowerCase(),
          birthDate: data.patient.dateOfBirth.toISOString().slice(0, 10),
        },
      },
      ...data.diagnoses.map((d) => ({
        resource: {
          resourceType: "Condition",
          id: d.id,
          code: { coding: [{ system: "http://hl7.org/fhir/sid/icd-10", code: d.icd10Code, display: d.description }] },
          subject: { reference: `Patient/${data.patient.id}` },
        },
      })),
      ...data.allergies.map((a) => ({
        resource: {
          resourceType: "AllergyIntolerance",
          id: a.id,
          code: { text: a.allergen },
          criticality: a.severity.toLowerCase(),
          patient: { reference: `Patient/${data.patient.id}` },
        },
      })),
      ...data.vitals.map((v) => ({
        resource: {
          resourceType: "Observation",
          id: v.id,
          status: "final",
          effectiveDateTime: v.recordedAt.toISOString(),
          subject: { reference: `Patient/${data.patient.id}` },
          component: [
            ...(v.temperatureC ? [{ code: { text: "Body temperature" }, valueQuantity: { value: v.temperatureC, unit: "Cel" } }] : []),
            ...(v.spo2Percent ? [{ code: { text: "SpO2" }, valueQuantity: { value: v.spo2Percent, unit: "%" } }] : []),
          ],
        },
      })),
    ],
  });
});
