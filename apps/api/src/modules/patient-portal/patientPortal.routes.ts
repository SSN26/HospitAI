import { Router } from "express";
import { z } from "zod";
import { UserRole } from "@prisma/client";
import { withTenantContext } from "../../config/prisma.js";
import { recordDataAccess } from "../../lib/audit.js";
import { authenticate, requireRoles, requireTenantScope } from "../../middleware/auth.js";
import { validateBody } from "../../middleware/security.js";

export const patientPortalRouter = Router();
patientPortalRouter.use(authenticate, requireTenantScope, requireRoles(UserRole.PATIENT));

patientPortalRouter.get("/me", async (req, res) => {
  const tenantId = req.auth!.tenantId!;
  const patientId = req.auth!.patientId;
  if (!patientId) {
    res.status(404).json({ error: "Patient profile not linked" });
    return;
  }

  const data = await withTenantContext(tenantId, req.auth!.role, async (tx) => {
    const [patient, appointments, prescriptions, labResults, invoices, payments, telemedicine] =
      await Promise.all([
        tx.patient.findFirst({
          where: { id: patientId, tenantId },
          include: { allergies: true, conditions: true, insurancePolicies: { include: { provider: true } } },
        }),
        tx.appointment.findMany({
          where: { tenantId, patientId },
          include: { doctor: { select: { firstName: true, lastName: true, specialty: true } }, department: true },
          orderBy: { scheduledStart: "desc" },
        }),
        tx.prescription.findMany({
          where: { tenantId, patientId },
          include: { items: true },
          orderBy: { createdAt: "desc" },
        }),
        // Patients ONLY see lab results explicitly released by an authorised clinician/lab verifier
        tx.labRequest.findMany({
          where: { tenantId, patientId, result: { releasedToPatientAt: { not: null } } },
          include: { testCatalog: true, result: true },
          orderBy: { requestedAt: "desc" },
        }),
        tx.invoice.findMany({
          where: { tenantId, patientId },
          include: { lineItems: true, payments: true },
          orderBy: { createdAt: "desc" },
        }),
        tx.payment.findMany({
          where: { tenantId, patientId },
          orderBy: { paidAt: "desc" },
        }),
        tx.telemedicineSession.findMany({
          where: { tenantId, patientId },
          orderBy: { createdAt: "desc" },
        }),
      ]);
    return { patient, appointments, prescriptions, labResults, invoices, payments, telemedicine };
  });

  await recordDataAccess({
    tenantId,
    userId: req.auth!.userId,
    patientId,
    resource: "PATIENT_PORTAL_SELF",
    purpose: "PATIENT_ACCESS",
    ipAddress: req.ip,
  });

  res.json(data);
});

patientPortalRouter.get("/doctors", async (req, res) => {
  const tenantId = req.auth!.tenantId!;
  const doctors = await withTenantContext(tenantId, req.auth!.role, (tx) =>
    tx.user.findMany({
      where: { tenantId, role: { in: ["DOCTOR", "SPECIALIST_DOCTOR"] }, isActive: true },
      select: {
        id: true,
        firstName: true,
        lastName: true,
        specialty: true,
        department: { select: { id: true, name: true } },
      },
    })
  );
  res.json({ doctors });
});

patientPortalRouter.post(
  "/appointments",
  validateBody(
    z.object({
      doctorId: z.string().uuid(),
      scheduledStart: z.string(),
      visitType: z.enum(["IN_PERSON", "TELEMEDICINE"]).default("IN_PERSON"),
      reason: z.string().min(3),
    })
  ),
  async (req, res) => {
    const tenantId = req.auth!.tenantId!;
    const patientId = req.auth!.patientId!;
    const start = new Date(req.body.scheduledStart);
    const end = new Date(start.getTime() + 20 * 60_000);

    const appointment = await withTenantContext(tenantId, req.auth!.role, async (tx) => {
      const created = await tx.appointment.create({
        data: {
          tenantId,
          patientId,
          doctorId: req.body.doctorId,
          scheduledStart: start,
          scheduledEnd: end,
          visitType: req.body.visitType,
          reason: req.body.reason,
        },
      });
      if (req.body.visitType === "TELEMEDICINE") {
        await tx.telemedicineSession.create({
          data: {
            tenantId,
            appointmentId: created.id,
            patientId,
            doctorId: req.body.doctorId,
            roomCode: `TELE-${Date.now().toString().slice(-6)}`,
          },
        });
      }
      return created;
    });
    res.status(201).json({ appointment });
  }
);

patientPortalRouter.post(
  "/refill-requests",
  validateBody(z.object({ drugName: z.string().min(2), notes: z.string().optional() })),
  async (req, res) => {
    const tenantId = req.auth!.tenantId!;
    const patientId = req.auth!.patientId!;
    const refill = await withTenantContext(tenantId, req.auth!.role, (tx) =>
      tx.prescription.create({
        data: {
          tenantId,
          patientId,
          prescriberId: req.auth!.userId,
          status: "PENDING",
          isRefillReq: true,
          notes: `Patient Refill Request: ${req.body.notes ?? ""}`.trim(),
          items: {
            create: [
              {
                tenantId,
                drugName: req.body.drugName,
                dosage: "As prescribed",
                frequency: "As directed",
                durationDays: 30,
                quantity: 30,
              },
            ],
          },
        },
        include: { items: true },
      })
    );
    res.status(201).json({ refill });
  }
);

patientPortalRouter.post(
  "/invoices/:invoiceId/pay",
  validateBody(
    z.object({
      amount: z.number().positive(),
      method: z.enum(["ECOCASH", "ONEMONEY", "INNBUCKS", "PAYNOW", "CARD"]).default("ECOCASH"),
      reference: z.string().optional(),
    })
  ),
  async (req, res) => {
    const tenantId = req.auth!.tenantId!;
    const patientId = req.auth!.patientId!;
    const invoiceId = String(req.params.invoiceId);
    const result = await withTenantContext(tenantId, req.auth!.role, async (tx) => {
      const invoice = await tx.invoice.findFirst({ where: { id: invoiceId, tenantId, patientId } });
      if (!invoice) throw Object.assign(new Error("Invoice not found"), { status: 404 });
      const bal = Number(invoice.balanceDue);
      if (req.body.amount > bal + 0.01) {
        throw Object.assign(new Error("Amount exceeds invoice balance"), { status: 400 });
      }
      const receiptNumber = `PT-RCP-${Date.now().toString().slice(-7)}`;
      const payment = await tx.payment.create({
        data: {
          tenantId,
          invoiceId: invoice.id,
          patientId,
          receiptNumber,
          amount: req.body.amount,
          currency: invoice.currency,
          method: req.body.method,
          reference: req.body.reference ?? `PORTAL-${Date.now()}`,
          recordedById: req.auth!.userId,
        },
      });
      const newPaid = Number(invoice.paidAmount) + req.body.amount;
      const newBal = Math.max(0, Number(invoice.totalAmount) - newPaid);
      const updated = await tx.invoice.update({
        where: { id: invoice.id },
        data: { paidAmount: newPaid, balanceDue: newBal, status: newBal <= 0.01 ? "PAID" : "PARTIAL" },
      });
      return { payment, invoice: updated };
    });
    res.status(201).json(result);
  }
);
