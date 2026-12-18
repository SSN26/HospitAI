import { Router } from "express";
import { z } from "zod";
import { withTenantContext } from "../../config/prisma.js";
import { authenticate, requirePermission, requireTenantScope } from "../../middleware/auth.js";
import { validateBody } from "../../middleware/security.js";

export const telemedicineRouter = Router();
telemedicineRouter.use(authenticate, requireTenantScope);

telemedicineRouter.get("/sessions", requirePermission("telemedicine:conduct"), async (req, res) => {
  const tenantId = req.auth!.tenantId!;
  const sessions = await withTenantContext(tenantId, req.auth!.role, (tx) =>
    tx.telemedicineSession.findMany({
      where: { tenantId },
      include: {
        patient: { select: { id: true, mrn: true, firstName: true, lastName: true, phone: true } },
        appointment: true,
      },
      orderBy: { createdAt: "desc" },
    })
  );
  res.json({ sessions });
});

telemedicineRouter.patch(
  "/sessions/:id/status",
  requirePermission("telemedicine:conduct"),
  validateBody(
    z.object({
      status: z.enum(["SCHEDULED", "WAITING_ROOM", "ACTIVE", "COMPLETED", "CANCELLED"]),
      summaryNotes: z.string().optional(),
    })
  ),
  async (req, res) => {
    const tenantId = req.auth!.tenantId!;
    const session = await withTenantContext(tenantId, req.auth!.role, (tx) =>
      tx.telemedicineSession.update({
        where: { id: String(req.params.id), tenantId },
        data: {
          status: req.body.status,
          summaryNotes: req.body.summaryNotes,
          ...(req.body.status === "ACTIVE" ? { startedAt: new Date() } : {}),
          ...(req.body.status === "COMPLETED" ? { endedAt: new Date() } : {}),
        },
      })
    );
    res.json({ session });
  }
);
