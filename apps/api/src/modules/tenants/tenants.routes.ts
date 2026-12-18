import { Router } from "express";
import { z } from "zod";
import { UserRole } from "@prisma/client";
import { prisma, withTenantContext } from "../../config/prisma.js";
import { hashPassword } from "../../lib/crypto.js";
import { recordAuditLog } from "../../lib/audit.js";
import { authenticate, requirePermission, requireTenantScope } from "../../middleware/auth.js";
import { validateBody } from "../../middleware/security.js";

export const tenantsRouter = Router();

// Public list of active hospitals for patient portal / login selector
tenantsRouter.get("/public/hospitals", async (_req, res) => {
  const hospitals = await prisma.tenant.findMany({
    where: { status: { in: ["ACTIVE", "TRIAL"] } },
    select: {
      id: true,
      code: true,
      slug: true,
      name: true,
      facilityType: true,
      city: true,
      country: true,
      logoUrl: true,
      primaryColor: true,
      accentColor: true,
    },
    orderBy: { name: "asc" },
  });
  res.json({ hospitals });
});

// Public hospital onboarding application
tenantsRouter.post(
  "/public/hospitals/register",
  validateBody(
    z.object({
      name: z.string().min(3),
      slug: z.string().min(3).regex(/^[a-z0-9-]+$/),
      facilityType: z.string().default("PRIVATE_HOSPITAL"),
      city: z.string().default("Harare"),
      country: z.string().default("Zimbabwe"),
      contactEmail: z.string().email(),
      contactPhone: z.string().min(6),
      adminFirstName: z.string().min(1),
      adminLastName: z.string().min(1),
      adminEmail: z.string().email(),
      adminPassword: z.string().min(8),
      planCode: z.string().default("ENTERPRISE"),
    })
  ),
  async (req, res) => {
    const existingSlug = await prisma.tenant.findUnique({ where: { slug: req.body.slug } });
    if (existingSlug) {
      res.status(409).json({ error: "Hospital slug already exists" });
      return;
    }
    const existingUser = await prisma.user.findUnique({
      where: { email: req.body.adminEmail.trim().toLowerCase() },
    });
    if (existingUser) {
      res.status(409).json({ error: "Admin email is already registered" });
      return;
    }

    const code = req.body.slug.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 6) + Math.floor(10 + Math.random() * 89);
    const passwordHash = await hashPassword(req.body.adminPassword);

    const created = await prisma.$transaction(async (tx) => {
      const tenant = await tx.tenant.create({
        data: {
          code,
          slug: req.body.slug,
          name: req.body.name,
          facilityType: req.body.facilityType,
          city: req.body.city,
          country: req.body.country,
          contactEmail: req.body.contactEmail,
          contactPhone: req.body.contactPhone,
          status: "PENDING_APPROVAL",
        },
      });
      const mainBranch = await tx.branch.create({
        data: {
          tenantId: tenant.id,
          code: "MAIN",
          name: `${tenant.name} Main Campus`,
          city: req.body.city,
          isMain: true,
        },
      });
      const ceoUser = await tx.user.create({
        data: {
          tenantId: tenant.id,
          branchId: mainBranch.id,
          email: req.body.adminEmail.trim().toLowerCase(),
          passwordHash,
          firstName: req.body.adminFirstName,
          lastName: req.body.adminLastName,
          phone: req.body.contactPhone,
          role: UserRole.HOSPITAL_CEO,
          emailVerifiedAt: new Date(),
        },
      });
      const plan = await tx.subscriptionPlan.findUnique({ where: { code: req.body.planCode } });
      if (plan) {
        const now = new Date();
        await tx.hospitalSubscription.create({
          data: {
            tenantId: tenant.id,
            planId: plan.id,
            cycle: "TRIAL",
            status: "TRIAL",
            enabledModules: plan.includedModules,
            aiQueryLimit: plan.aiMonthlyQueries,
            currentPeriodStart: now,
            currentPeriodEnd: new Date(now.getTime() + plan.trialDays * 86_400_000),
          },
        });
      }
      return { tenant, ceoUser };
    });

    await recordAuditLog({
      tenantId: created.tenant.id,
      actorId: created.ceoUser.id,
      actorRole: UserRole.HOSPITAL_CEO,
      action: "HOSPITAL_ONBOARDING_SUBMITTED",
      resourceType: "Tenant",
      resourceId: created.tenant.id,
    });

    res.status(201).json({
      ok: true,
      hospital: {
        id: created.tenant.id,
        slug: created.tenant.slug,
        name: created.tenant.name,
        status: created.tenant.status,
      },
      message: "Hospital onboarding submitted. Awaiting SaaS Super Admin approval.",
    });
  }
);

// Authenticated Hospital Config, Branches, Departments, Users, Audit Logs
tenantsRouter.get("/hospital/config", authenticate, requireTenantScope, async (req, res) => {
  const hospital = await prisma.tenant.findUnique({
    where: { id: req.auth!.tenantId! },
    include: {
      branches: true,
      departments: true,
      wards: { include: { beds: true } },
    },
  });
  res.json({ hospital });
});

tenantsRouter.patch(
  "/hospital/config",
  authenticate,
  requireTenantScope,
  requirePermission("hospital:config:manage"),
  validateBody(
    z.object({
      name: z.string().min(2).optional(),
      motto: z.string().optional(),
      primaryColor: z.string().optional(),
      secondaryColor: z.string().optional(),
      accentColor: z.string().optional(),
      logoUrl: z.string().optional(),
      defaultCurrency: z.string().optional(),
      supportedCurrencies: z.array(z.string()).optional(),
      contactEmail: z.string().email().optional(),
      contactPhone: z.string().optional(),
    })
  ),
  async (req, res) => {
    const updated = await prisma.tenant.update({
      where: { id: req.auth!.tenantId! },
      data: req.body,
    });
    await recordAuditLog({
      tenantId: req.auth!.tenantId,
      actorId: req.auth!.userId,
      actorRole: req.auth!.role,
      action: "HOSPITAL_CONFIG_UPDATED",
      resourceType: "Tenant",
      resourceId: updated.id,
      detailsJson: req.body,
    });
    res.json({ hospital: updated });
  }
);

tenantsRouter.post(
  "/hospital/branches",
  authenticate,
  requireTenantScope,
  requirePermission("hospital:config:manage"),
  validateBody(z.object({ code: z.string().min(2), name: z.string().min(2), city: z.string().optional(), address: z.string().optional() })),
  async (req, res) => {
    const branch = await withTenantContext(req.auth!.tenantId, req.auth!.role, (tx) =>
      tx.branch.create({ data: { tenantId: req.auth!.tenantId!, ...req.body } })
    );
    res.status(201).json({ branch });
  }
);

tenantsRouter.post(
  "/hospital/departments",
  authenticate,
  requireTenantScope,
  requirePermission("hospital:departments:manage"),
  validateBody(
    z.object({
      code: z.string().min(2),
      name: z.string().min(2),
      branchId: z.string().uuid().optional(),
      category: z.string().default("CLINICAL"),
      monthlyBudget: z.number().nonnegative().default(0),
    })
  ),
  async (req, res) => {
    const department = await withTenantContext(req.auth!.tenantId, req.auth!.role, (tx) =>
      tx.department.create({ data: { tenantId: req.auth!.tenantId!, ...req.body } })
    );
    res.status(201).json({ department });
  }
);

tenantsRouter.get(
  "/hospital/users",
  authenticate,
  requireTenantScope,
  requirePermission("hospital:users:manage"),
  async (req, res) => {
    const users = await prisma.user.findMany({
      where: { tenantId: req.auth!.tenantId! },
      select: {
        id: true,
        email: true,
        firstName: true,
        lastName: true,
        phone: true,
        role: true,
        customPermissions: true,
        specialty: true,
        isActive: true,
        mfaEnabled: true,
        suspendedAt: true,
        lastLoginAt: true,
        branch: { select: { id: true, name: true } },
        department: { select: { id: true, name: true } },
      },
      orderBy: { createdAt: "desc" },
    });
    res.json({ users });
  }
);

tenantsRouter.post(
  "/hospital/users",
  authenticate,
  requireTenantScope,
  requirePermission("hospital:users:manage"),
  validateBody(
    z.object({
      email: z.string().email(),
      firstName: z.string().min(1),
      lastName: z.string().min(1),
      role: z.nativeEnum(UserRole),
      password: z.string().min(8),
      phone: z.string().optional(),
      branchId: z.string().uuid().optional(),
      departmentId: z.string().uuid().optional(),
      specialty: z.string().optional(),
    })
  ),
  async (req, res) => {
    if (req.body.role === UserRole.SAAS_SUPER_ADMIN) {
      res.status(403).json({ error: "Cannot create SaaS Super Admin inside a hospital" });
      return;
    }
    const passwordHash = await hashPassword(req.body.password);
    const user = await prisma.user.create({
      data: {
        tenantId: req.auth!.tenantId!,
        email: req.body.email.trim().toLowerCase(),
        firstName: req.body.firstName,
        lastName: req.body.lastName,
        role: req.body.role,
        passwordHash,
        phone: req.body.phone,
        branchId: req.body.branchId,
        departmentId: req.body.departmentId,
        specialty: req.body.specialty,
        emailVerifiedAt: new Date(),
      },
      select: {
        id: true,
        email: true,
        firstName: true,
        lastName: true,
        role: true,
        tenantId: true,
      },
    });
    await recordAuditLog({
      tenantId: req.auth!.tenantId,
      actorId: req.auth!.userId,
      actorRole: req.auth!.role,
      action: "USER_CREATED",
      resourceType: "User",
      resourceId: user.id,
      detailsJson: { email: user.email, role: user.role },
    });
    res.status(201).json({ user });
  }
);

tenantsRouter.patch(
  "/hospital/users/:userId/status",
  authenticate,
  requireTenantScope,
  requirePermission("hospital:users:manage"),
  validateBody(z.object({ suspended: z.boolean(), reason: z.string().optional() })),
  async (req, res) => {
    const target = await prisma.user.findFirst({
      where: { id: String(req.params.userId), tenantId: req.auth!.tenantId! },
    });
    if (!target) {
      res.status(404).json({ error: "User not found in this hospital" });
      return;
    }
    const updated = await prisma.user.update({
      where: { id: target.id },
      data: {
        isActive: !req.body.suspended,
        suspendedAt: req.body.suspended ? new Date() : null,
        suspensionReason: req.body.suspended ? req.body.reason ?? "Suspended by administrator" : null,
      },
    });
    if (req.body.suspended) {
      await prisma.userSession.updateMany({
        where: { userId: target.id, revokedAt: null },
        data: { revokedAt: new Date() },
      });
    }
    await recordAuditLog({
      tenantId: req.auth!.tenantId,
      actorId: req.auth!.userId,
      actorRole: req.auth!.role,
      action: req.body.suspended ? "USER_SUSPENDED" : "USER_REACTIVATED",
      resourceType: "User",
      resourceId: target.id,
    });
    res.json({ ok: true, isActive: updated.isActive });
  }
);

tenantsRouter.get(
  "/hospital/audit-logs",
  authenticate,
  requireTenantScope,
  requirePermission("hospital:audit:read"),
  async (req, res) => {
    const logs = await prisma.auditLog.findMany({
      where: { tenantId: req.auth!.tenantId! },
      orderBy: { createdAt: "desc" },
      take: 100,
      include: { actor: { select: { email: true, firstName: true, lastName: true, role: true } } },
    });
    res.json({ logs });
  }
);
