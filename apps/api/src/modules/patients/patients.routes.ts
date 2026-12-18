import { Router } from "express";
import { z } from "zod";
import { withTenantContext } from "../../config/prisma.js";
import { recordAuditLog, recordDataAccess } from "../../lib/audit.js";
import { authenticate, requirePermission, requireTenantScope } from "../../middleware/auth.js";
import { validateBody } from "../../middleware/security.js";

export const patientsRouter = Router();
patientsRouter.use(authenticate, requireTenantScope);

patientsRouter.get("/", requirePermission("patients:read"), async (req, res) => {
  const q = typeof req.query.q === "string" ? req.query.q.trim() : "";
  const patients = await withTenantContext(req.auth!.tenantId, req.auth!.role, (tx) =>
    tx.patient.findMany({
      where: {
        tenantId: req.auth!.tenantId!,
        ...(q
          ? {
              OR: [
                { firstName: { contains: q, mode: "insensitive" } },
                { lastName: { contains: q, mode: "insensitive" } },
                { mrn: { contains: q, mode: "insensitive" } },
                { nationalId: { contains: q, mode: "insensitive" } },
                { phone: { contains: q, mode: "insensitive" } },
              ],
            }
          : {}),
      },
      include: {
        allergies: true,
        conditions: true,
        insurancePolicies: { include: { provider: true } },
      },
      orderBy: { createdAt: "desc" },
      take: 100,
    })
  );
  res.json({ patients });
});

patientsRouter.post(
  "/",
  requirePermission("patients:write"),
  validateBody(
    z.object({
      firstName: z.string().min(1),
      lastName: z.string().min(1),
      dateOfBirth: z.string(),
      gender: z.enum(["MALE", "FEMALE", "OTHER", "UNSPECIFIED"]).default("UNSPECIFIED"),
      nationalId: z.string().optional(),
      passportNumber: z.string().optional(),
      phone: z.string().min(6),
      email: z.string().email().optional().or(z.literal("")),
      address: z.string().optional(),
      city: z.string().optional(),
      bloodGroup: z.string().optional(),
      nextOfKinName: z.string().optional(),
      nextOfKinPhone: z.string().optional(),
      nextOfKinRelation: z.string().optional(),
      medicalHistoryText: z.string().optional(),
    })
  ),
  async (req, res) => {
    const tenantId = req.auth!.tenantId!;
    const mrn = `MRN-${Date.now().toString().slice(-7)}-${Math.floor(10 + Math.random() * 89)}`;

    const patient = await withTenantContext(tenantId, req.auth!.role, async (tx) => {
      const created = await tx.patient.create({
        data: {
          tenantId,
          mrn,
          firstName: req.body.firstName,
          lastName: req.body.lastName,
          dateOfBirth: new Date(req.body.dateOfBirth),
          gender: req.body.gender,
          nationalId: req.body.nationalId || null,
          passportNumber: req.body.passportNumber || null,
          phone: req.body.phone,
          email: req.body.email || null,
          address: req.body.address || null,
          city: req.body.city || null,
          bloodGroup: req.body.bloodGroup || null,
          nextOfKinName: req.body.nextOfKinName || null,
          nextOfKinPhone: req.body.nextOfKinPhone || null,
          nextOfKinRelation: req.body.nextOfKinRelation || null,
          medicalHistoryText: req.body.medicalHistoryText || null,
        },
      });
      await tx.patientIdentifier.create({
        data: { tenantId, patientId: created.id, type: "MRN", value: mrn, isPrimary: true },
      });
      if (req.body.nationalId) {
        await tx.patientIdentifier.create({
          data: { tenantId, patientId: created.id, type: "NATIONAL_ID", value: req.body.nationalId },
        });
      }
      return created;
    });

    await recordAuditLog({
      tenantId,
      actorId: req.auth!.userId,
      actorRole: req.auth!.role,
      action: "PATIENT_REGISTERED",
      resourceType: "Patient",
      resourceId: patient.id,
      detailsJson: { mrn: patient.mrn },
    });

    res.status(201).json({ patient });
  }
);

patientsRouter.get("/:patientId", requirePermission("patients:read"), async (req, res) => {
  const tenantId = req.auth!.tenantId!;
  const patientId = String(req.params.patientId);

  const patient = await withTenantContext(tenantId, req.auth!.role, (tx) =>
    tx.patient.findFirst({
      where: { id: patientId, tenantId },
      include: {
        identifiers: true,
        allergies: true,
        conditions: true,
        emergencyContacts: true,
        documents: true,
        consents: true,
        admissions: { include: { ward: true, bed: true }, orderBy: { admittedAt: "desc" } },
        appointments: { orderBy: { scheduledStart: "desc" }, take: 20 },
        insurancePolicies: { include: { provider: true } },
      },
    })
  );

  if (!patient) {
    res.status(404).json({ error: "Patient not found in this hospital" });
    return;
  }

  await recordDataAccess({
    tenantId,
    userId: req.auth!.userId,
    patientId: patient.id,
    resource: "PatientProfile",
    ipAddress: req.ip,
  });

  res.json({ patient });
});

patientsRouter.post(
  "/:patientId/allergies",
  requirePermission("patients:write"),
  validateBody(
    z.object({
      allergen: z.string().min(1),
      category: z.string().default("MEDICATION"),
      severity: z.string().default("MODERATE"),
      reaction: z.string().optional(),
    })
  ),
  async (req, res) => {
    const tenantId = req.auth!.tenantId!;
    const patientId = String(req.params.patientId);
    const patient = await withTenantContext(tenantId, req.auth!.role, (tx) =>
      tx.patient.findFirst({ where: { id: patientId, tenantId } })
    );
    if (!patient) {
      res.status(404).json({ error: "Patient not found" });
      return;
    }
    const allergy = await withTenantContext(tenantId, req.auth!.role, (tx) =>
      tx.patientAllergy.create({ data: { tenantId, patientId, ...req.body } })
    );
    res.status(201).json({ allergy });
  }
);

patientsRouter.post(
  "/:patientId/conditions",
  requirePermission("patients:write"),
  validateBody(
    z.object({
      conditionName: z.string().min(1),
      icd10Code: z.string().optional(),
      status: z.string().default("ACTIVE"),
      notes: z.string().optional(),
    })
  ),
  async (req, res) => {
    const tenantId = req.auth!.tenantId!;
    const patientId = String(req.params.patientId);
    const patient = await withTenantContext(tenantId, req.auth!.role, (tx) =>
      tx.patient.findFirst({ where: { id: patientId, tenantId } })
    );
    if (!patient) {
      res.status(404).json({ error: "Patient not found" });
      return;
    }
    const condition = await withTenantContext(tenantId, req.auth!.role, (tx) =>
      tx.patientCondition.create({ data: { tenantId, patientId, ...req.body } })
    );
    res.status(201).json({ condition });
  }
);

patientsRouter.post(
  "/:patientId/consents",
  requirePermission("patients:write"),
  validateBody(
    z.object({
      consentType: z.string().min(2),
      granted: z.boolean().default(true),
      policyVersion: z.string().default("1.0"),
    })
  ),
  async (req, res) => {
    const tenantId = req.auth!.tenantId!;
    const patientId = String(req.params.patientId);
    const consent = await withTenantContext(tenantId, req.auth!.role, (tx) =>
      tx.patientConsent.create({
        data: {
          tenantId,
          patientId,
          consentType: req.body.consentType,
          granted: req.body.granted,
          policyVersion: req.body.policyVersion,
          recordedById: req.auth!.userId,
        },
      })
    );
    res.status(201).json({ consent });
  }
);

// HL7 FHIR R4 Patient Resource Export
patientsRouter.get("/:patientId/fhir", requirePermission("clinical:fhir:export"), async (req, res) => {
  const tenantId = req.auth!.tenantId!;
  const patient = await withTenantContext(tenantId, req.auth!.role, (tx) =>
    tx.patient.findFirst({
      where: { id: String(req.params.patientId), tenantId },
      include: { identifiers: true },
    })
  );
  if (!patient) {
    res.status(404).json({ error: "Patient not found" });
    return;
  }
  res.json({
    resourceType: "Patient",
    id: patient.id,
    identifier: patient.identifiers.map((id) => ({
      system: `urn:hospitai:${id.type.toLowerCase()}`,
      value: id.value,
    })),
    name: [{ use: "official", family: patient.lastName, given: [patient.firstName] }],
    telecom: [
      { system: "phone", value: patient.phone, use: "mobile" },
      ...(patient.email ? [{ system: "email", value: patient.email }] : []),
    ],
    gender: patient.gender.toLowerCase(),
    birthDate: patient.dateOfBirth.toISOString().slice(0, 10),
    address: patient.address ? [{ text: patient.address, city: patient.city ?? undefined }] : [],
  });
});
