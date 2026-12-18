import { Router } from "express";
import { z } from "zod";
import { withTenantContext } from "../../config/prisma.js";
import { recordAuditLog } from "../../lib/audit.js";
import { authenticate, requirePermission, requireTenantScope } from "../../middleware/auth.js";
import { validateBody } from "../../middleware/security.js";

export const pharmacyRouter = Router();
pharmacyRouter.use(authenticate, requireTenantScope);

const KNOWN_DRUG_INTERACTIONS: Record<string, string[]> = {
  WARFARIN: ["ASPIRIN", "IBUPROFEN", "CIPROFLOXACIN", "METRONIDAZOLE"],
  ASPIRIN: ["WARFARIN", "IBUPROFEN", "ENOXAPARIN"],
  METFORMIN: ["CONTRAST_DYE", "FUROSEMIDE"],
  CIPROFLOXACIN: ["WARFARIN", "THEOPHYLLINE"],
  LISINOPRIL: ["SPIRONOLACTONE", "POTASSIUM", "IBUPROFEN"],
};

pharmacyRouter.get("/medicines", requirePermission("pharmacy:read"), async (req, res) => {
  const tenantId = req.auth!.tenantId!;
  const medicines = await withTenantContext(tenantId, req.auth!.role, (tx) =>
    tx.medicine.findMany({
      where: { tenantId, isActive: true },
      include: { batches: { where: { qtyOnHand: { gt: 0 } }, orderBy: { expiryDate: "asc" } } },
      orderBy: { genericName: "asc" },
    })
  );
  const now = new Date();
  const in60Days = new Date(now.getTime() + 60 * 86_400_000);
  const enriched = medicines.map((m) => {
    const totalStock = m.batches.reduce((sum, b) => sum + b.qtyOnHand, 0);
    const expiringSoon = m.batches.filter((b) => b.expiryDate <= in60Days);
    return {
      ...m,
      totalStock,
      isLowStock: totalStock <= m.reorderThreshold,
      expiringSoonCount: expiringSoon.length,
    };
  });
  res.json({ medicines: enriched });
});

pharmacyRouter.post(
  "/medicines",
  requirePermission("pharmacy:stock:manage"),
  validateBody(
    z.object({
      sku: z.string().min(2),
      genericName: z.string().min(2),
      brandName: z.string().optional(),
      category: z.string().default("GENERAL"),
      dosageForm: z.string().default("TABLET"),
      strength: z.string().optional(),
      unitPrice: z.number().nonnegative(),
      reorderThreshold: z.number().int().nonnegative().default(50),
      interactionTags: z.array(z.string()).default([]),
    })
  ),
  async (req, res) => {
    const tenantId = req.auth!.tenantId!;
    const medicine = await withTenantContext(tenantId, req.auth!.role, (tx) =>
      tx.medicine.create({ data: { tenantId, ...req.body } })
    );
    res.status(201).json({ medicine });
  }
);

pharmacyRouter.post(
  "/medicines/:id/batches",
  requirePermission("pharmacy:stock:manage"),
  validateBody(
    z.object({
      batchNumber: z.string().min(2),
      expiryDate: z.string(),
      qtyReceived: z.number().int().positive(),
      costPrice: z.number().nonnegative(),
    })
  ),
  async (req, res) => {
    const tenantId = req.auth!.tenantId!;
    const medicineId = String(req.params.id);
    const batch = await withTenantContext(tenantId, req.auth!.role, async (tx) => {
      const created = await tx.medicineBatch.create({
        data: {
          tenantId,
          medicineId,
          batchNumber: req.body.batchNumber,
          expiryDate: new Date(req.body.expiryDate),
          qtyReceived: req.body.qtyReceived,
          qtyOnHand: req.body.qtyReceived,
          costPrice: req.body.costPrice,
        },
      });
      await tx.stockMovement.create({
        data: {
          tenantId,
          medicineId,
          batchId: created.id,
          movementType: "IN_PO",
          quantityDelta: req.body.qtyReceived,
          performedById: req.auth!.userId,
          notes: `Batch ${created.batchNumber} received`,
        },
      });
      return created;
    });
    res.status(201).json({ batch });
  }
);

pharmacyRouter.get("/prescriptions", requirePermission("pharmacy:read"), async (req, res) => {
  const tenantId = req.auth!.tenantId!;
  const prescriptions = await withTenantContext(tenantId, req.auth!.role, (tx) =>
    tx.prescription.findMany({
      where: { tenantId },
      include: {
        patient: { select: { id: true, mrn: true, firstName: true, lastName: true, allergies: true } },
        items: { include: { medicine: true } },
      },
      orderBy: { createdAt: "desc" },
      take: 100,
    })
  );
  res.json({ prescriptions });
});

pharmacyRouter.post(
  "/dispense",
  requirePermission("pharmacy:dispense"),
  validateBody(
    z.object({
      prescriptionId: z.string().uuid().optional(),
      patientId: z.string().uuid(),
      medicineId: z.string().uuid(),
      quantity: z.number().int().positive(),
    })
  ),
  async (req, res) => {
    const tenantId = req.auth!.tenantId!;
    const result = await withTenantContext(tenantId, req.auth!.role, async (tx) => {
      const [medicine, patient, recentPrescriptions] = await Promise.all([
        tx.medicine.findFirst({ where: { id: req.body.medicineId, tenantId } }),
        tx.patient.findFirst({ where: { id: req.body.patientId, tenantId }, include: { allergies: true } }),
        tx.prescription.findMany({
          where: { tenantId, patientId: req.body.patientId, status: { in: ["PENDING", "PARTIAL", "DISPENSED"] } },
          include: { items: true },
          take: 5,
        }),
      ]);
      if (!medicine || !patient) {
        throw Object.assign(new Error("Medicine or patient not found"), { status: 404 });
      }

      // Check allergies & drug-drug interaction warnings
      const warnings: string[] = [];
      const upperDrug = medicine.genericName.toUpperCase();
      for (const allergy of patient.allergies) {
        if (upperDrug.includes(allergy.allergen.toUpperCase())) {
          warnings.push(`ALLERGY ALERT: Patient has documented ${allergy.severity} allergy to ${allergy.allergen}`);
        }
      }
      const interactsWith = KNOWN_DRUG_INTERACTIONS[upperDrug] ?? [];
      for (const rx of recentPrescriptions) {
        for (const item of rx.items) {
          if (interactsWith.some((k) => item.drugName.toUpperCase().includes(k))) {
            warnings.push(`INTERACTION WARNING: ${medicine.genericName} interacts with active prescription ${item.drugName}`);
          }
        }
      }

      // FEFO: First-Expired, First-Out non-expired batches
      const batches = await tx.medicineBatch.findMany({
        where: {
          tenantId,
          medicineId: medicine.id,
          qtyOnHand: { gt: 0 },
          expiryDate: { gt: new Date() },
        },
        orderBy: { expiryDate: "asc" },
      });

      const availableQty = batches.reduce((sum, b) => sum + b.qtyOnHand, 0);
      if (availableQty < req.body.quantity) {
        throw Object.assign(new Error(`Insufficient non-expired stock (available: ${availableQty})`), { status: 409 });
      }

      let remaining = req.body.quantity;
      const records = [];
      for (const batch of batches) {
        if (remaining <= 0) break;
        const take = Math.min(remaining, batch.qtyOnHand);
        await tx.medicineBatch.update({
          where: { id: batch.id },
          data: { qtyOnHand: batch.qtyOnHand - take },
        });
        const charge = Number(medicine.unitPrice) * take;
        const rec = await tx.dispenseRecord.create({
          data: {
            tenantId,
            prescriptionId: req.body.prescriptionId,
            patientId: patient.id,
            medicineId: medicine.id,
            batchId: batch.id,
            pharmacistId: req.auth!.userId,
            quantity: take,
            totalCharge: charge,
          },
        });
        await tx.stockMovement.create({
          data: {
            tenantId,
            medicineId: medicine.id,
            batchId: batch.id,
            movementType: "OUT_DISPENSE",
            quantityDelta: -take,
            referenceId: rec.id,
            performedById: req.auth!.userId,
          },
        });
        records.push(rec);
        remaining -= take;
      }

      if (req.body.prescriptionId) {
        await tx.prescription.update({
          where: { id: req.body.prescriptionId },
          data: { status: "DISPENSED" },
        });
      }
      return { records, warnings };
    });

    await recordAuditLog({
      tenantId,
      actorId: req.auth!.userId,
      actorRole: req.auth!.role,
      action: "MEDICINE_DISPENSED",
      resourceType: "DispenseRecord",
      resourceId: result.records[0]?.id ?? null,
    });
    res.status(201).json(result);
  }
);

pharmacyRouter.get("/stock-movements", requirePermission("pharmacy:read"), async (req, res) => {
  const tenantId = req.auth!.tenantId!;
  const movements = await withTenantContext(tenantId, req.auth!.role, (tx) =>
    tx.stockMovement.findMany({
      where: { tenantId },
      include: { medicine: { select: { genericName: true, sku: true } }, batch: { select: { batchNumber: true } } },
      orderBy: { createdAt: "desc" },
      take: 100,
    })
  );
  res.json({ movements });
});
