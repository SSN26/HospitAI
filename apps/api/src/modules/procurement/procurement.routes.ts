import { Router } from "express";
import { z } from "zod";
import { withTenantContext } from "../../config/prisma.js";
import { recordAuditLog } from "../../lib/audit.js";
import { authenticate, requirePermission, requireTenantScope } from "../../middleware/auth.js";
import { validateBody } from "../../middleware/security.js";

export const procurementRouter = Router();
procurementRouter.use(authenticate, requireTenantScope);

procurementRouter.get("/suppliers", requirePermission("procurement:read"), async (req, res) => {
  const tenantId = req.auth!.tenantId!;
  const suppliers = await withTenantContext(tenantId, req.auth!.role, (tx) =>
    tx.supplier.findMany({ where: { tenantId, isActive: true }, orderBy: { name: "asc" } })
  );
  res.json({ suppliers });
});

procurementRouter.get("/purchase-orders", requirePermission("procurement:read"), async (req, res) => {
  const tenantId = req.auth!.tenantId!;
  const orders = await withTenantContext(tenantId, req.auth!.role, (tx) =>
    tx.purchaseOrder.findMany({
      where: { tenantId },
      include: { supplier: true, items: true, goodsReceivedNotes: true },
      orderBy: { createdAt: "desc" },
    })
  );
  res.json({ orders });
});

procurementRouter.post(
  "/purchase-orders",
  requirePermission("procurement:request"),
  validateBody(
    z.object({
      supplierId: z.string().uuid(),
      expectedDelivery: z.string().optional(),
      items: z
        .array(
          z.object({
            itemName: z.string().min(2),
            category: z.string().default("MEDICAL_CONSUMABLE"),
            quantity: z.number().int().positive(),
            unitCost: z.number().nonnegative(),
          })
        )
        .min(1),
    })
  ),
  async (req, res) => {
    const tenantId = req.auth!.tenantId!;
    const totalAmount = req.body.items.reduce(
      (sum: number, i: { quantity: number; unitCost: number }) => sum + i.quantity * i.unitCost,
      0
    );
    const poNumber = `PO-${Date.now().toString().slice(-7)}`;

    const po = await withTenantContext(tenantId, req.auth!.role, async (tx) => {
      const created = await tx.purchaseOrder.create({
        data: {
          tenantId,
          supplierId: req.body.supplierId,
          poNumber,
          totalAmount,
          expectedDelivery: req.body.expectedDelivery ? new Date(req.body.expectedDelivery) : null,
          createdById: req.auth!.userId,
          status: "PENDING_APPROVAL",
          items: {
            create: req.body.items.map((item: any) => ({ tenantId, ...item })),
          },
        },
        include: { supplier: true, items: true },
      });

      // Automatically surface high-value or all POs in Executive Approval Centre
      await tx.aiApprovalRequest.create({
        data: {
          tenantId,
          requesterId: req.auth!.userId,
          agentKey: "procurement",
          actionType: "PURCHASE_APPROVAL",
          title: `Approve Purchase Order ${poNumber} (${created.supplier.name})`,
          description: `Purchase Order ${poNumber} with ${created.items.length} line item(s) totaling USD ${totalAmount.toFixed(2)}.`,
          amount: totalAmount,
          currency: "USD",
          payloadJson: { purchaseOrderId: created.id, poNumber },
        },
      });
      return created;
    });

    res.status(201).json({ purchaseOrder: po });
  }
);

procurementRouter.post(
  "/purchase-orders/:id/receive",
  requirePermission("procurement:orders:manage"),
  validateBody(z.object({ notes: z.string().optional() })),
  async (req, res) => {
    const tenantId = req.auth!.tenantId!;
    const poId = String(req.params.id);
    const grnNumber = `GRN-${Date.now().toString().slice(-7)}`;
    const result = await withTenantContext(tenantId, req.auth!.role, async (tx) => {
      const po = await tx.purchaseOrder.update({
        where: { id: poId, tenantId },
        data: { status: "RECEIVED" },
      });
      const grn = await tx.goodsReceivedNote.create({
        data: {
          tenantId,
          purchaseOrderId: poId,
          grnNumber,
          receivedById: req.auth!.userId,
          notes: req.body.notes,
        },
      });
      return { po, grn };
    });

    await recordAuditLog({
      tenantId,
      actorId: req.auth!.userId,
      actorRole: req.auth!.role,
      action: "GOODS_RECEIVED",
      resourceType: "GoodsReceivedNote",
      resourceId: result.grn.id,
    });
    res.status(201).json(result);
  }
);

procurementRouter.get("/equipment", requirePermission("procurement:read"), async (req, res) => {
  const tenantId = req.auth!.tenantId!;
  const equipment = await withTenantContext(tenantId, req.auth!.role, (tx) =>
    tx.equipmentItem.findMany({ where: { tenantId }, orderBy: { name: "asc" } })
  );
  res.json({ equipment });
});
