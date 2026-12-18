import { Router } from "express";
import { z } from "zod";
import { withTenantContext } from "../../config/prisma.js";
import { recordAuditLog } from "../../lib/audit.js";
import { authenticate, requirePermission, requireTenantScope } from "../../middleware/auth.js";
import { validateBody } from "../../middleware/security.js";

export const billingRouter = Router();
billingRouter.use(authenticate, requireTenantScope);

billingRouter.get("/invoices", requirePermission("billing:read"), async (req, res) => {
  const tenantId = req.auth!.tenantId!;
  const invoices = await withTenantContext(tenantId, req.auth!.role, (tx) =>
    tx.invoice.findMany({
      where: { tenantId },
      include: {
        patient: { select: { id: true, mrn: true, firstName: true, lastName: true } },
        lineItems: { include: { department: { select: { id: true, name: true } } } },
        payments: true,
        creditNotes: true,
      },
      orderBy: { createdAt: "desc" },
      take: 100,
    })
  );
  res.json({ invoices });
});

billingRouter.post(
  "/invoices",
  requirePermission("billing:write"),
  validateBody(
    z.object({
      patientId: z.string().uuid(),
      currency: z.string().default("USD"),
      taxAmount: z.number().nonnegative().default(0),
      discountAmount: z.number().nonnegative().default(0),
      dueDate: z.string().optional(),
      items: z
        .array(
          z.object({
            departmentId: z.string().uuid().optional(),
            category: z.enum(["CONSULTATION", "PROCEDURE", "LAB", "RADIOLOGY", "PHARMACY", "ADMISSION"]),
            description: z.string().min(2),
            quantity: z.number().int().positive().default(1),
            unitPrice: z.number().nonnegative(),
          })
        )
        .min(1),
    })
  ),
  async (req, res) => {
    const tenantId = req.auth!.tenantId!;
    const subtotal = req.body.items.reduce(
      (sum: number, item: { quantity: number; unitPrice: number }) => sum + item.quantity * item.unitPrice,
      0
    );
    const totalAmount = Math.max(0, subtotal + req.body.taxAmount - req.body.discountAmount);
    const invoiceNumber = `INV-${Date.now().toString().slice(-7)}-${Math.floor(10 + Math.random() * 89)}`;

    const invoice = await withTenantContext(tenantId, req.auth!.role, (tx) =>
      tx.invoice.create({
        data: {
          tenantId,
          patientId: req.body.patientId,
          invoiceNumber,
          currency: req.body.currency,
          subtotal,
          taxAmount: req.body.taxAmount,
          discountAmount: req.body.discountAmount,
          totalAmount,
          paidAmount: 0,
          balanceDue: totalAmount,
          status: "ISSUED",
          dueDate: req.body.dueDate ? new Date(req.body.dueDate) : new Date(Date.now() + 14 * 86_400_000),
          issuedById: req.auth!.userId,
          lineItems: {
            create: req.body.items.map((item: any) => ({
              tenantId,
              departmentId: item.departmentId,
              category: item.category,
              description: item.description,
              quantity: item.quantity,
              unitPrice: item.unitPrice,
              lineTotal: item.quantity * item.unitPrice,
            })),
          },
        },
        include: { lineItems: true },
      })
    );

    await recordAuditLog({
      tenantId,
      actorId: req.auth!.userId,
      actorRole: req.auth!.role,
      action: "INVOICE_CREATED",
      resourceType: "Invoice",
      resourceId: invoice.id,
      detailsJson: { invoiceNumber, totalAmount, currency: invoice.currency },
    });
    res.status(201).json({ invoice });
  }
);

billingRouter.post(
  "/invoices/:invoiceId/payments",
  requirePermission("billing:payment:record"),
  validateBody(
    z.object({
      amount: z.number().positive(),
      currency: z.string().default("USD"),
      method: z.enum(["CASH", "ECOCASH", "ONEMONEY", "INNBUCKS", "PAYNOW", "BANK_TRANSFER", "CARD", "INSURANCE"]),
      reference: z.string().optional(),
    })
  ),
  async (req, res) => {
    const tenantId = req.auth!.tenantId!;
    const invoiceId = String(req.params.invoiceId);
    const result = await withTenantContext(tenantId, req.auth!.role, async (tx) => {
      const invoice = await tx.invoice.findFirst({ where: { id: invoiceId, tenantId } });
      if (!invoice) throw Object.assign(new Error("Invoice not found"), { status: 404 });

      const currentBalance = Number(invoice.balanceDue);
      if (req.body.amount > currentBalance + 0.01) {
        throw Object.assign(new Error(`Payment exceeds outstanding balance (${currentBalance})`), { status: 400 });
      }

      const receiptNumber = `RCP-${Date.now().toString().slice(-7)}-${Math.floor(10 + Math.random() * 89)}`;
      const payment = await tx.payment.create({
        data: {
          tenantId,
          invoiceId: invoice.id,
          patientId: invoice.patientId,
          receiptNumber,
          amount: req.body.amount,
          currency: req.body.currency,
          method: req.body.method,
          reference: req.body.reference,
          recordedById: req.auth!.userId,
        },
      });

      const newPaid = Number(invoice.paidAmount) + req.body.amount;
      const newBalance = Math.max(0, Number(invoice.totalAmount) - newPaid);
      const newStatus = newBalance <= 0.01 ? "PAID" : "PARTIAL";

      const updatedInvoice = await tx.invoice.update({
        where: { id: invoice.id },
        data: { paidAmount: newPaid, balanceDue: newBalance, status: newStatus },
      });
      return { payment, invoice: updatedInvoice };
    });

    await recordAuditLog({
      tenantId,
      actorId: req.auth!.userId,
      actorRole: req.auth!.role,
      action: "PAYMENT_RECORDED",
      resourceType: "Payment",
      resourceId: result.payment.id,
      detailsJson: { amount: req.body.amount, method: req.body.method },
    });
    res.status(201).json(result);
  }
);

billingRouter.post(
  "/invoices/:invoiceId/credit-notes",
  requirePermission("billing:credit_note:issue"),
  validateBody(z.object({ amount: z.number().positive(), reason: z.string().min(3) })),
  async (req, res) => {
    const tenantId = req.auth!.tenantId!;
    const invoiceId = String(req.params.invoiceId);
    const result = await withTenantContext(tenantId, req.auth!.role, async (tx) => {
      const invoice = await tx.invoice.findFirst({ where: { id: invoiceId, tenantId } });
      if (!invoice) throw Object.assign(new Error("Invoice not found"), { status: 404 });
      const creditNoteNumber = `CN-${Date.now().toString().slice(-7)}`;
      const creditNote = await tx.creditNote.create({
        data: {
          tenantId,
          invoiceId: invoice.id,
          patientId: invoice.patientId,
          creditNoteNumber,
          amount: req.body.amount,
          reason: req.body.reason,
          approvedById: req.auth!.userId,
        },
      });
      const newBalance = Math.max(0, Number(invoice.balanceDue) - req.body.amount);
      const updatedInvoice = await tx.invoice.update({
        where: { id: invoice.id },
        data: {
          balanceDue: newBalance,
          status: newBalance <= 0.01 ? "PAID" : invoice.status,
        },
      });
      return { creditNote, invoice: updatedInvoice };
    });
    res.status(201).json(result);
  }
);

billingRouter.get("/reconciliation", requirePermission("finance:reports:read"), async (req, res) => {
  const tenantId = req.auth!.tenantId!;
  const [payments, invoices] = await withTenantContext(tenantId, req.auth!.role, (tx) =>
    Promise.all([
      tx.payment.findMany({ where: { tenantId } }),
      tx.invoice.findMany({ where: { tenantId } }),
    ])
  );

  const byMethod: Record<string, number> = {};
  for (const p of payments) {
    byMethod[p.method] = (byMethod[p.method] ?? 0) + Number(p.amount);
  }
  const totalInvoiced = invoices.reduce((s, i) => s + Number(i.totalAmount), 0);
  const totalCollected = payments.reduce((s, p) => s + Number(p.amount), 0);
  const totalOutstanding = invoices.reduce((s, i) => s + Number(i.balanceDue), 0);

  res.json({
    totalInvoiced,
    totalCollected,
    totalOutstanding,
    byMethod,
    gatewaysConfigured: {
      paynow: Boolean(process.env.PAYNOW_INTEGRATION_ID),
      ecocash: Boolean(process.env.ECOCASH_MERCHANT_CODE),
      onemoney: Boolean(process.env.ONEMONEY_MERCHANT_ID),
    },
  });
});
