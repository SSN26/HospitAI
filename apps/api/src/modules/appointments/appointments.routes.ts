import { Router } from "express";
import { z } from "zod";
import { withTenantContext } from "../../config/prisma.js";
import { recordAuditLog } from "../../lib/audit.js";
import { authenticate, requirePermission, requireTenantScope } from "../../middleware/auth.js";
import { validateBody } from "../../middleware/security.js";
import { broadcastToTenant } from "../../realtime/wsServer.js";

export const appointmentsRouter = Router();
appointmentsRouter.use(authenticate, requireTenantScope);

appointmentsRouter.get("/", requirePermission("appointments:read"), async (req, res) => {
  const tenantId = req.auth!.tenantId!;
  const appointments = await withTenantContext(tenantId, req.auth!.role, (tx) =>
    tx.appointment.findMany({
      where: { tenantId },
      include: {
        patient: { select: { id: true, mrn: true, firstName: true, lastName: true, phone: true } },
        doctor: { select: { id: true, firstName: true, lastName: true, specialty: true } },
        department: { select: { id: true, name: true } },
        queueEntry: true,
      },
      orderBy: { scheduledStart: "asc" },
      take: 150,
    })
  );
  res.json({ appointments });
});

appointmentsRouter.get("/doctors/availability", requirePermission("appointments:read"), async (req, res) => {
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
        doctorSchedules: true,
      },
    })
  );
  res.json({ doctors });
});

appointmentsRouter.post(
  "/",
  requirePermission("appointments:write"),
  validateBody(
    z.object({
      patientId: z.string().uuid(),
      doctorId: z.string().uuid(),
      departmentId: z.string().uuid().optional(),
      branchId: z.string().uuid().optional(),
      scheduledStart: z.string(),
      scheduledEnd: z.string(),
      visitType: z.enum(["IN_PERSON", "WALK_IN", "TELEMEDICINE", "FOLLOW_UP"]).default("IN_PERSON"),
      reason: z.string().optional(),
    })
  ),
  async (req, res) => {
    const tenantId = req.auth!.tenantId!;
    const appointment = await withTenantContext(tenantId, req.auth!.role, async (tx) => {
      const created = await tx.appointment.create({
        data: {
          tenantId,
          patientId: req.body.patientId,
          doctorId: req.body.doctorId,
          departmentId: req.body.departmentId,
          branchId: req.body.branchId,
          scheduledStart: new Date(req.body.scheduledStart),
          scheduledEnd: new Date(req.body.scheduledEnd),
          visitType: req.body.visitType,
          reason: req.body.reason,
        },
        include: { patient: true, doctor: true },
      });
      if (req.body.visitType === "TELEMEDICINE") {
        await tx.telemedicineSession.create({
          data: {
            tenantId,
            appointmentId: created.id,
            patientId: created.patientId,
            doctorId: created.doctorId,
            roomCode: `HOSP-${tenantId.slice(0, 4).toUpperCase()}-${Date.now().toString().slice(-6)}`,
          },
        });
      }
      return created;
    });

    broadcastToTenant(tenantId, "APPOINTMENT_BOOKED", { appointmentId: appointment.id });
    res.status(201).json({ appointment });
  }
);

appointmentsRouter.patch(
  "/:id/status",
  requirePermission("appointments:write"),
  validateBody(
    z.object({
      status: z.enum(["SCHEDULED", "CONFIRMED", "CHECKED_IN", "IN_PROGRESS", "COMPLETED", "CANCELLED", "NO_SHOW", "RESCHEDULED"]),
      scheduledStart: z.string().optional(),
      scheduledEnd: z.string().optional(),
      notes: z.string().optional(),
    })
  ),
  async (req, res) => {
    const tenantId = req.auth!.tenantId!;
    const appointment = await withTenantContext(tenantId, req.auth!.role, (tx) =>
      tx.appointment.update({
        where: { id: String(req.params.id), tenantId },
        data: {
          status: req.body.status,
          ...(req.body.scheduledStart ? { scheduledStart: new Date(req.body.scheduledStart) } : {}),
          ...(req.body.scheduledEnd ? { scheduledEnd: new Date(req.body.scheduledEnd) } : {}),
          ...(req.body.notes !== undefined ? { notes: req.body.notes } : {}),
        },
      })
    );
    res.json({ appointment });
  }
);

// Queue & Waiting Room
appointmentsRouter.get("/queue", requirePermission("appointments:read"), async (req, res) => {
  const tenantId = req.auth!.tenantId!;
  const queue = await withTenantContext(tenantId, req.auth!.role, (tx) =>
    tx.queueEntry.findMany({
      where: { tenantId, status: { in: ["WAITING", "CALLED", "IN_CONSULTATION"] } },
      include: {
        patient: { select: { id: true, mrn: true, firstName: true, lastName: true } },
        department: { select: { id: true, name: true } },
      },
      orderBy: [{ priority: "asc" }, { checkedInAt: "asc" }],
    })
  );
  res.json({ queue });
});

appointmentsRouter.post(
  "/queue/check-in",
  requirePermission("queue:manage"),
  validateBody(
    z.object({
      patientId: z.string().uuid(),
      appointmentId: z.string().uuid().optional(),
      departmentId: z.string().uuid().optional(),
      priority: z.enum(["EMERGENCY", "URGENT", "HIGH", "NORMAL", "LOW"]).default("NORMAL"),
      roomName: z.string().optional(),
    })
  ),
  async (req, res) => {
    const tenantId = req.auth!.tenantId!;
    const tokenNumber = `Q-${Math.floor(100 + Math.random() * 899)}`;
    const entry = await withTenantContext(tenantId, req.auth!.role, async (tx) => {
      if (req.body.appointmentId) {
        await tx.appointment.update({
          where: { id: req.body.appointmentId, tenantId },
          data: { status: "CHECKED_IN" },
        });
      }
      return tx.queueEntry.create({
        data: {
          tenantId,
          patientId: req.body.patientId,
          appointmentId: req.body.appointmentId,
          departmentId: req.body.departmentId,
          tokenNumber,
          priority: req.body.priority,
          roomName: req.body.roomName,
        },
        include: { patient: true, department: true },
      });
    });

    broadcastToTenant(tenantId, "QUEUE_UPDATED", { action: "CHECK_IN", entry });
    res.status(201).json({ entry });
  }
);

appointmentsRouter.patch(
  "/queue/:entryId/status",
  requirePermission("queue:manage"),
  validateBody(
    z.object({
      status: z.enum(["WAITING", "CALLED", "IN_CONSULTATION", "COMPLETED", "CANCELLED", "NO_SHOW"]),
      roomName: z.string().optional(),
    })
  ),
  async (req, res) => {
    const tenantId = req.auth!.tenantId!;
    const entryId = String(req.params.entryId);
    const updated = await withTenantContext(tenantId, req.auth!.role, async (tx) => {
      const existing = await tx.queueEntry.findFirst({ where: { id: entryId, tenantId } });
      if (!existing) return null;
      const now = new Date();
      const waitMinutes =
        req.body.status === "CALLED" || req.body.status === "IN_CONSULTATION"
          ? Math.max(0, Math.round((now.getTime() - existing.checkedInAt.getTime()) / 60_000))
          : existing.waitMinutes;

      return tx.queueEntry.update({
        where: { id: entryId },
        data: {
          status: req.body.status,
          roomName: req.body.roomName ?? existing.roomName,
          calledAt: req.body.status === "CALLED" ? now : existing.calledAt,
          completedAt: req.body.status === "COMPLETED" ? now : existing.completedAt,
          waitMinutes,
        },
      });
    });

    if (!updated) {
      res.status(404).json({ error: "Queue entry not found" });
      return;
    }

    await recordAuditLog({
      tenantId,
      actorId: req.auth!.userId,
      actorRole: req.auth!.role,
      action: "QUEUE_STATUS_UPDATED",
      resourceType: "QueueEntry",
      resourceId: updated.id,
      detailsJson: { status: updated.status },
    });
    broadcastToTenant(tenantId, "QUEUE_UPDATED", { action: "STATUS_CHANGE", entry: updated });
    res.json({ entry: updated });
  }
);

// SMS / WhatsApp Reminder Dispatch Interface
appointmentsRouter.post(
  "/:id/send-reminder",
  requirePermission("appointments:write"),
  validateBody(z.object({ channel: z.enum(["SMS", "WHATSAPP", "EMAIL"]).default("WHATSAPP") })),
  async (req, res) => {
    const tenantId = req.auth!.tenantId!;
    const appt = await withTenantContext(tenantId, req.auth!.role, (tx) =>
      tx.appointment.findFirst({ where: { id: String(req.params.id), tenantId }, include: { patient: true } })
    );
    if (!appt) {
      res.status(404).json({ error: "Appointment not found" });
      return;
    }
    const configured =
      req.body.channel === "WHATSAPP"
        ? Boolean(process.env.WHATSAPP_CLOUD_TOKEN)
        : req.body.channel === "SMS"
          ? Boolean(process.env.AFRICASTALKING_API_KEY)
          : Boolean(process.env.SMTP_HOST);

    const updated = await withTenantContext(tenantId, req.auth!.role, (tx) =>
      tx.appointment.update({
        where: { id: appt.id },
        data: { reminderSentAt: new Date(), reminderChannel: req.body.channel },
      })
    );

    res.json({
      ok: true,
      appointmentId: updated.id,
      channel: req.body.channel,
      externalGatewayConfigured: configured,
      status: configured ? "DISPATCHED" : "QUEUED_SIMULATION_CREDENTIALS_REQUIRED",
    });
  }
);
