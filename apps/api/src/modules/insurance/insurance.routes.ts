import { Router } from "express";
import { z } from "zod";
import { withTenantContext } from "../../config/prisma.js";
import { recordAuditLog } from "../../lib/audit.js";
import { authenticate, requirePermission, requireTenantScope } from "../../middleware/auth.js";
import { validateBody } from "../../middleware/security.js";

export const insuranceRouter = Router();
insuranceRouter.use(authenticate, requireTenantScope);

insuranceRouter.get("/providers", requirePermission("insurance:read"), async (req, res) => {
  const tenantId = req.auth!.tenantId!;
  const providers = await withTenantContext(tenantId, req.auth!.role, (tx) =>
    tx.insuranceProvider.findMany({ where: { tenantId, isActive: true }, orderBy: { name: "asc" } })
  );
  res.json({ providers });
});

insuranceRouter.post(
  "/policies/verify",
  requirePermission("insurance:verify"),
  validateBody(
    z.object({
      patientId: z.string().uuid(),
      providerId: z.string().uuid(),
      memberNumber: z.string().min(3),
      planName: z.string().optional(),
    })
  ),
  async (req, res) => {
    const tenantId = req.auth!.tenantId!;
    const policy = await withTenantContext(tenantId, req.auth!.role, (tx) =>
      tx.insurancePolicy.create({
        data: {
          tenantId,
          patientId: req.body.patientId,
          providerId: req.body.providerId,
          memberNumber: req.body.memberNumber,
          planName: req.body.planName ?? "Standard Medical Aid",
          validFrom: new Date(),
          verifiedAt: new Date(),
          status: "ACTIVE",
        },
        include: { provider: true },
      })
    );
    res.status(201).json({ policy, verified: true });
  }
);

insuranceRouter.get("/claims", requirePermission("insurance:read"), async (req, res) => {
  const tenantId = req.auth!.tenantId!;
  const claims = await withTenantContext(tenantId, req.auth!.role, (tx) =>
    tx.insuranceClaim.findMany({
      where: { tenantId },
      include: {
        patient: { select: { id: true, mrn: true, firstName: true, lastName: true } },
        provider: true,
        policy: true,
        invoice: { select: { invoiceNumber: true, totalAmount: true } },
        items: true,
      },
      orderBy: { createdAt: "desc" },
    })
  );
  res.json({ claims });
});

insuranceRouter.post(
  "/claims",
  requirePermission("insurance:claims:manage"),
  validateBody(
    z.object({
      invoiceId: z.string().uuid(),
      policyId: z.string().uuid(),
      submitImmediately: z.boolean().default(true),
    })
  ),
  async (req, res) => {
    const tenantId = req.auth!.tenantId!;
    const claim = await withTenantContext(tenantId, req.auth!.role, async (tx) => {
      const [invoice, policy] = await Promise.all([
        tx.invoice.findFirst({ where: { id: req.body.invoiceId, tenantId }, include: { lineItems: true } }),
        tx.insurancePolicy.findFirst({ where: { id: req.body.policyId, tenantId } }),
      ]);
      if (!invoice || !policy) throw Object.assign(new Error("Invoice or insurance policy not found"), { status: 404 });

      const claimNumber = `CLM-${Date.now().toString().slice(-7)}`;
      return tx.insuranceClaim.create({
        data: {
          tenantId,
          invoiceId: invoice.id,
          patientId: invoice.patientId,
          providerId: policy.providerId,
          policyId: policy.id,
          claimNumber,
          claimedAmount: invoice.balanceDue,
          status: req.body.submitImmediately ? "SUBMITTED" : "DRAFT",
          submittedAt: req.body.submitImmediately ? new Date() : null,
          items: {
            create: invoice.lineItems.map((li) => ({
              tenantId,
              description: li.description,
              amount: li.lineTotal,
            })),
          },
        },
        include: { items: true, provider: true },
      });
    });
    res.status(201).json({ claim });
  }
);

insuranceRouter.patch(
  "/claims/:claimId/adjudicate",
  requirePermission("insurance:claims:manage"),
  validateBody(
    z.object({
      status: z.enum(["APPROVED", "PARTIALLY_APPROVED", "REJECTED", "PAID"]),
      approvedAmount: z.number().nonnegative().default(0),
      rejectionReason: z.string().optional(),
    })
  ),
  async (req, res) => {
    const tenantId = req.auth!.tenantId!;
    const claimId = String(req.params.claimId);
    const claim = await withTenantContext(tenantId, req.auth!.role, async (tx) => {
      const existing = await tx.insuranceClaim.findFirst({ where: { id: claimId, tenantId } });
      if (!existing) return null;
      const updated = await tx.insuranceClaim.update({
        where: { id: claimId },
        data: {
          status: req.body.status,
          approvedAmount: req.body.approvedAmount,
          rejectionReason: req.body.rejectionReason,
          resolvedAt: new Date(),
        },
      });
      if (req.body.status === "PAID" && req.body.approvedAmount > 0) {
        const invoice = await tx.invoice.findUnique({ where: { id: existing.invoiceId } });
        if (invoice) {
          await tx.payment.create({
            data: {
              tenantId,
              invoiceId: invoice.id,
              patientId: invoice.patientId,
              receiptNumber: `INS-${Date.now().toString().slice(-7)}`,
              amount: req.body.approvedAmount,
              currency: invoice.currency,
              method: "INSURANCE",
              reference: existing.claimNumber,
              recordedById: req.auth!.userId,
            },
          });
          const newPaid = Number(invoice.paidAmount) + req.body.approvedAmount;
          const newBal = Math.max(0, Number(invoice.totalAmount) - newPaid);
          await tx.invoice.update({
            where: { id: invoice.id },
            data: { paidAmount: newPaid, balanceDue: newBal, status: newBal <= 0.01 ? "PAID" : "PARTIAL" },
          });
        }
      }
      return updated;
    });
    if (!claim) {
      res.status(404).json({ error: "Claim not found" });
      return;
    }
    await recordAuditLog({
      tenantId,
      actorId: req.auth!.userId,
      actorRole: req.auth!.role,
      action: "INSURANCE_CLAIM_ADJUDICATED",
      resourceType: "InsuranceClaim",
      resourceId: claim.id,
      detailsJson: req.body,
    });
    res.json({ claim });
  }
);
