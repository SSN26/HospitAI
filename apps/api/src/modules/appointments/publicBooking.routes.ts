import { Router } from "express";
import { z } from "zod";
import { prisma } from "../../config/prisma.js";
import { env } from "../../config/env.js";
import { recordAuditLog } from "../../lib/audit.js";
import { createRateLimiter, validateBody } from "../../middleware/security.js";
import { broadcastToTenant } from "../../realtime/wsServer.js";

export const publicBookingRouter = Router();
const publicBookingLimiter = createRateLimiter({ windowMs: 60_000, max: 30, keyPrefix: "public-book" });

publicBookingRouter.post(
  "/appointments/ai-recommend",
  publicBookingLimiter,
  validateBody(
    z.object({
      needDescription: z.string().min(3),
      preferredCity: z.string().optional(),
      visitType: z.enum(["IN_PERSON", "TELEMEDICINE"]).default("IN_PERSON"),
    })
  ),
  async (req, res) => {
    const doctors = await prisma.user.findMany({
      where: {
        role: { in: ["DOCTOR", "SPECIALIST_DOCTOR"] },
        isActive: true,
        suspendedAt: null,
        tenant: { status: { in: ["ACTIVE", "TRIAL"] } },
      },
      include: {
        tenant: {
          select: {
            id: true,
            name: true,
            slug: true,
            city: true,
            address: true,
            primaryColor: true,
          },
        },
        department: { select: { id: true, name: true } },
      },
    });

    const candidates = doctors
      .filter((d) => d.tenant !== null)
      .map((d) => ({
        hospitalId: d.tenant!.id,
        hospitalName: d.tenant!.name,
        hospitalSlug: d.tenant!.slug,
        hospitalCity: d.tenant!.city || "Harare",
        hospitalAddress: d.tenant!.address || "",
        doctorId: d.id,
        doctorName: `${d.firstName} ${d.lastName}`,
        doctorSpecialty: d.specialty || "General Practice",
        departmentId: d.department?.id || null,
        departmentName: d.department?.name || "Outpatient Department",
      }));

    try {
      const resp = await fetch(`${env.AI_ENGINE_URL}/v1/public/recommend-booking`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-HospitAI-Secret": env.AI_ENGINE_SHARED_SECRET,
        },
        body: JSON.stringify({
          need_description: req.body.needDescription,
          preferred_city: req.body.preferredCity || null,
          visit_type: req.body.visitType,
          candidates,
        }),
      });
      if (resp.ok) {
        const aiRec = await resp.json();
        res.json(aiRec);
        return;
      }
    } catch {
      // Deterministic fallback grounded strictly on live DB candidates
    }

    const need = req.body.needDescription.toLowerCase();
    const cityPref = (req.body.preferredCity || "").trim().toLowerCase();
    const scored = candidates
      .map((c) => {
        let score = 10;
        if (cityPref && c.hospitalCity.toLowerCase().includes(cityPref)) score += 35;
        if (need.includes("cardio") || need.includes("heart") || need.includes("chest")) {
          if (c.doctorSpecialty.toLowerCase().includes("cardio") || c.departmentName.toLowerCase().includes("cardio")) {
            score += 40;
          }
        }
        return {
          ...c,
          matchScore: score,
          matchReason: `${c.doctorSpecialty} at ${c.hospitalName} (${c.hospitalCity})`,
        };
      })
      .sort((a, b) => b.matchScore - a.matchScore);

    res.json({
      topPick: scored[0] || null,
      recommendations: scored.slice(0, 6),
      aiSummary: scored[0]
        ? `HospitAI recommends ${scored[0].doctorName} (${scored[0].doctorSpecialty}) at ${scored[0].hospitalName}.`
        : "No active doctors available.",
    });
  }
);

publicBookingRouter.post(
  "/appointments/book",
  publicBookingLimiter,
  validateBody(
    z.object({
      hospitalId: z.string().uuid(),
      doctorId: z.string().uuid(),
      departmentId: z.string().uuid().nullable().optional(),
      scheduledStart: z.string(),
      visitType: z.enum(["IN_PERSON", "TELEMEDICINE"]).default("IN_PERSON"),
      firstName: z.string().min(1),
      lastName: z.string().min(1),
      phone: z.string().min(6),
      email: z.string().email().optional().or(z.literal("")),
      dateOfBirth: z.string().default("1990-01-01"),
      gender: z.enum(["MALE", "FEMALE", "OTHER", "UNSPECIFIED"]).default("UNSPECIFIED"),
      reason: z.string().min(3),
    })
  ),
  async (req, res) => {
    const [hospital, doctor] = await Promise.all([
      prisma.tenant.findFirst({
        where: { id: req.body.hospitalId, status: { in: ["ACTIVE", "TRIAL"] } },
      }),
      prisma.user.findFirst({
        where: {
          id: req.body.doctorId,
          tenantId: req.body.hospitalId,
          role: { in: ["DOCTOR", "SPECIALIST_DOCTOR"] },
          isActive: true,
        },
      }),
    ]);

    if (!hospital || !doctor) {
      res.status(404).json({ error: "Selected hospital or doctor is unavailable" });
      return;
    }

    const start = new Date(req.body.scheduledStart);
    if (Number.isNaN(start.getTime())) {
      res.status(400).json({ error: "Invalid appointment date/time" });
      return;
    }
    const end = new Date(start.getTime() + 20 * 60_000);
    const normalizedEmail = req.body.email ? req.body.email.trim().toLowerCase() : null;

    const booking = await prisma.$transaction(async (tx) => {
      let patient = await tx.patient.findFirst({
        where: {
          tenantId: hospital.id,
          OR: [
            ...(normalizedEmail ? [{ email: normalizedEmail }] : []),
            { phone: req.body.phone.trim() },
          ],
        },
      });

      if (!patient) {
        const mrn = `MRN-${hospital.code}-${Date.now().toString().slice(-6)}`;
        patient = await tx.patient.create({
          data: {
            tenantId: hospital.id,
            mrn,
            firstName: req.body.firstName.trim(),
            lastName: req.body.lastName.trim(),
            dateOfBirth: new Date(req.body.dateOfBirth),
            gender: req.body.gender,
            phone: req.body.phone.trim(),
            email: normalizedEmail,
          },
        });
        await tx.patientIdentifier.create({
          data: { tenantId: hospital.id, patientId: patient.id, type: "MRN", value: mrn, isPrimary: true },
        });
      }

      const appointment = await tx.appointment.create({
        data: {
          tenantId: hospital.id,
          departmentId: req.body.departmentId || doctor.departmentId || null,
          patientId: patient.id,
          doctorId: doctor.id,
          scheduledStart: start,
          scheduledEnd: end,
          visitType: req.body.visitType,
          reason: req.body.reason.trim(),
          status: "SCHEDULED",
        },
      });

      let telemedicineRoomCode: string | null = null;
      if (req.body.visitType === "TELEMEDICINE") {
        telemedicineRoomCode = `TELE-${hospital.code}-${Date.now().toString().slice(-6)}`;
        await tx.telemedicineSession.create({
          data: {
            tenantId: hospital.id,
            appointmentId: appointment.id,
            patientId: patient.id,
            doctorId: doctor.id,
            roomCode: telemedicineRoomCode,
          },
        });
      }

      return { patient, appointment, telemedicineRoomCode };
    });

    await recordAuditLog({
      tenantId: hospital.id,
      action: "PUBLIC_AI_APPOINTMENT_BOOKED",
      resourceType: "Appointment",
      resourceId: booking.appointment.id,
      ipAddress: req.ip,
      detailsJson: {
        hospitalName: hospital.name,
        doctorId: doctor.id,
        visitType: req.body.visitType,
      },
    });
    broadcastToTenant(hospital.id, "APPOINTMENT_BOOKED", { appointmentId: booking.appointment.id });

    res.status(201).json({
      ok: true,
      booking: {
        appointmentId: booking.appointment.id,
        mrn: booking.patient.mrn,
        hospitalName: hospital.name,
        hospitalAddress: hospital.address,
        hospitalCity: hospital.city,
        doctorName: `${doctor.firstName} ${doctor.lastName}`,
        doctorSpecialty: doctor.specialty || "General Practice",
        scheduledStart: booking.appointment.scheduledStart,
        visitType: booking.appointment.visitType,
        telemedicineRoomCode: booking.telemedicineRoomCode,
        status: booking.appointment.status,
      },
    });
  }
);
