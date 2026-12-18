import { Router } from "express";
import { z } from "zod";
import { UserRole } from "@prisma/client";
import { prisma } from "../../config/prisma.js";
import { cache } from "../../config/redis.js";
import { hashPassword } from "../../lib/crypto.js";
import { recordAuditLog } from "../../lib/audit.js";
import { authenticate, requireRoles } from "../../middleware/auth.js";
import { validateBody } from "../../middleware/security.js";

export const superAdminRouter = Router();

superAdminRouter.use(authenticate, requireRoles(UserRole.SAAS_SUPER_ADMIN));

superAdminRouter.get("/overview", async (_req, res) => {
  const [totalHospitals, activeHospitals, pendingHospitals, suspendedHospitals, subscriptions, tickets, usageMetrics] =
    await Promise.all([
      prisma.tenant.count(),
      prisma.tenant.count({ where: { status: { in: ["ACTIVE", "TRIAL"] } } }),
      prisma.tenant.count({ where: { status: "PENDING_APPROVAL" } }),
      prisma.tenant.count({ where: { status: "SUSPENDED" } }),
      prisma.hospitalSubscription.findMany({ include: { plan: true } }),
      prisma.supportTicket.count({ where: { status: { in: ["OPEN", "IN_PROGRESS"] } } }),
      prisma.tenantUsageMetric.findMany(),
    ]);

  const mrrUsd = subscriptions
    .filter((s) => s.status === "ACTIVE")
    .reduce((acc, s) => acc + Number(s.customPriceUsd ?? s.plan.monthlyPriceUsd), 0);

  const totalAiQueries = usageMetrics.reduce((acc, u) => acc + u.aiQueriesUsed, 0);

  res.json({
    kpis: {
      totalHospitals,
      activeHospitals,
      pendingHospitals,
      suspendedHospitals,
      mrrUsd,
      openSupportTickets: tickets,
      totalAiQueries,
    },
  });
});

superAdminRouter.get("/hospitals", async (_req, res) => {
  const hospitals = await prisma.tenant.findMany({
    orderBy: { createdAt: "desc" },
    include: {
      subscriptions: { include: { plan: true }, orderBy: { createdAt: "desc" }, take: 1 },
      _count: { select: { users: true, branches: true } },
    },
  });
  res.json({ hospitals });
});

superAdminRouter.post(
  "/hospitals",
  validateBody(
    z.object({
      name: z.string().min(3),
      slug: z.string().min(3).regex(/^[a-z0-9-]+$/),
      code: z.string().min(2),
      city: z.string().default("Harare"),
      country: z.string().default("Zimbabwe"),
      defaultCurrency: z.string().default("USD"),
      ceoEmail: z.string().email(),
      ceoFirstName: z.string().min(1),
      ceoLastName: z.string().min(1),
      ceoPassword: z.string().min(8),
      planCode: z.string().default("ENTERPRISE"),
    })
  ),
  async (req, res) => {
    const passwordHash = await hashPassword(req.body.ceoPassword);
    const created = await prisma.$transaction(async (tx) => {
      const tenant = await tx.tenant.create({
        data: {
          code: req.body.code.toUpperCase(),
          slug: req.body.slug,
          name: req.body.name,
          city: req.body.city,
          country: req.body.country,
          defaultCurrency: req.body.defaultCurrency,
          status: "ACTIVE",
          onboardingApprovedAt: new Date(),
          onboardingApprovedById: req.auth!.userId,
        },
      });
      const branch = await tx.branch.create({
        data: { tenantId: tenant.id, code: "MAIN", name: `${tenant.name} Main`, isMain: true },
      });
      const ceo = await tx.user.create({
        data: {
          tenantId: tenant.id,
          branchId: branch.id,
          email: req.body.ceoEmail.toLowerCase(),
          passwordHash,
          firstName: req.body.ceoFirstName,
          lastName: req.body.ceoLastName,
          role: UserRole.HOSPITAL_CEO,
          emailVerifiedAt: new Date(),
        },
      });
      const plan = await tx.subscriptionPlan.findUnique({ where: { code: req.body.planCode } });
      if (plan) {
        await tx.hospitalSubscription.create({
          data: {
            tenantId: tenant.id,
            planId: plan.id,
            cycle: "MONTHLY",
            status: "ACTIVE",
            enabledModules: plan.includedModules,
            aiQueryLimit: plan.aiMonthlyQueries,
            currentPeriodStart: new Date(),
            currentPeriodEnd: new Date(Date.now() + 30 * 86_400_000),
          },
        });
      }
      return { tenant, ceo };
    });

    await recordAuditLog({
      actorId: req.auth!.userId,
      actorRole: req.auth!.role,
      action: "PLATFORM_PROVISIONED_HOSPITAL",
      resourceType: "Tenant",
      resourceId: created.tenant.id,
    });
    res.status(201).json({ hospital: created.tenant, ceoEmail: created.ceo.email });
  }
);

superAdminRouter.post("/hospitals/:id/approve", async (req, res) => {
  const hospital = await prisma.tenant.update({
    where: { id: String(req.params.id) },
    data: {
      status: "ACTIVE",
      onboardingApprovedAt: new Date(),
      onboardingApprovedById: req.auth!.userId,
      suspendedAt: null,
    },
  });
  await recordAuditLog({
    tenantId: hospital.id,
    actorId: req.auth!.userId,
    actorRole: req.auth!.role,
    action: "HOSPITAL_APPROVED",
    resourceType: "Tenant",
    resourceId: hospital.id,
  });
  res.json({ hospital });
});

superAdminRouter.post(
  "/hospitals/:id/suspend",
  validateBody(z.object({ reason: z.string().min(3) })),
  async (req, res) => {
    const hospital = await prisma.tenant.update({
      where: { id: String(req.params.id) },
      data: {
        status: "SUSPENDED",
        suspendedAt: new Date(),
        suspensionReason: req.body.reason,
      },
    });
    await recordAuditLog({
      tenantId: hospital.id,
      actorId: req.auth!.userId,
      actorRole: req.auth!.role,
      action: "HOSPITAL_SUSPENDED",
      resourceType: "Tenant",
      resourceId: hospital.id,
      detailsJson: { reason: req.body.reason },
    });
    res.json({ hospital });
  }
);

superAdminRouter.patch(
  "/hospitals/:id/limits",
  validateBody(
    z.object({
      aiMonthlyQueryLimit: z.number().int().positive().optional(),
      maxUsers: z.number().int().positive().optional(),
      maxBranches: z.number().int().positive().optional(),
    })
  ),
  async (req, res) => {
    const hospital = await prisma.tenant.update({
      where: { id: String(req.params.id) },
      data: req.body,
    });
    res.json({ hospital });
  }
);

superAdminRouter.get("/plans", async (_req, res) => {
  const plans = await prisma.subscriptionPlan.findMany({ orderBy: { monthlyPriceUsd: "asc" } });
  res.json({ plans });
});

superAdminRouter.post(
  "/plans",
  validateBody(
    z.object({
      code: z.string().min(2),
      name: z.string().min(2),
      description: z.string().optional(),
      monthlyPriceUsd: z.number().nonnegative(),
      annualPriceUsd: z.number().nonnegative(),
      trialDays: z.number().int().nonnegative().default(14),
      includedModules: z.array(z.string()),
      aiMonthlyQueries: z.number().int().positive().default(5000),
      maxUsers: z.number().int().positive().default(100),
      maxBranches: z.number().int().positive().default(3),
    })
  ),
  async (req, res) => {
    const plan = await prisma.subscriptionPlan.create({ data: req.body });
    res.status(201).json({ plan });
  }
);

superAdminRouter.get("/subscriptions", async (_req, res) => {
  const subscriptions = await prisma.hospitalSubscription.findMany({
    include: {
      tenant: { select: { id: true, name: true, slug: true, status: true } },
      plan: true,
      invoices: { orderBy: { createdAt: "desc" }, take: 5 },
    },
    orderBy: { createdAt: "desc" },
  });
  res.json({ subscriptions });
});

superAdminRouter.patch(
  "/subscriptions/:id",
  validateBody(
    z.object({
      status: z.enum(["TRIAL", "ACTIVE", "PAST_DUE", "GRACE_PERIOD", "SUSPENDED", "EXPIRED", "CANCELLED"]).optional(),
      cycle: z.enum(["MONTHLY", "ANNUAL", "TRIAL"]).optional(),
      customPriceUsd: z.number().nonnegative().optional(),
      aiQueryLimit: z.number().int().positive().optional(),
      enabledModules: z.array(z.string()).optional(),
    })
  ),
  async (req, res) => {
    const subscription = await prisma.hospitalSubscription.update({
      where: { id: String(req.params.id) },
      data: req.body,
    });
    res.json({ subscription });
  }
);

superAdminRouter.get("/tickets", async (_req, res) => {
  const tickets = await prisma.supportTicket.findMany({
    include: { tenant: { select: { id: true, name: true } } },
    orderBy: { createdAt: "desc" },
  });
  res.json({ tickets });
});

superAdminRouter.patch(
  "/tickets/:id",
  validateBody(z.object({ status: z.enum(["OPEN", "IN_PROGRESS", "RESOLVED", "CLOSED"]), resolution: z.string().optional() })),
  async (req, res) => {
    const ticket = await prisma.supportTicket.update({
      where: { id: String(req.params.id) },
      data: req.body,
    });
    res.json({ ticket });
  }
);

superAdminRouter.get("/health", async (_req, res) => {
  const dbCheck = await prisma.$queryRaw`SELECT 1 AS ok`;
  const redisPing = await cache.health();
  res.json({
    status: "HEALTHY",
    database: dbCheck ? "CONNECTED" : "ERROR",
    redis: redisPing,
    timestamp: new Date().toISOString(),
  });
});
