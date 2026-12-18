import { Router } from "express";
import { z } from "zod";
import { authenticator } from "otplib";
import jwt from "jsonwebtoken";
import { UserRole } from "@prisma/client";
import { prisma } from "../../config/prisma.js";
import { env } from "../../config/env.js";
import {
  decryptSensitive,
  encryptSensitive,
  hashPassword,
  randomToken,
  sha256,
  verifyPassword,
} from "../../lib/crypto.js";
import { getPermissionsForRole, ROLE_HOME_ROUTE } from "../../lib/rbac.js";
import { recordAuditLog } from "../../lib/audit.js";
import { authenticate, requirePermission, signAccessToken, signRefreshToken } from "../../middleware/auth.js";
import { createRateLimiter, validateBody } from "../../middleware/security.js";

export const authRouter = Router();
const authRateLimiter = createRateLimiter({ windowMs: 60_000, max: 20, keyPrefix: "auth" });

const LoginSchema = z
  .object({
    identifier: z.string().trim().min(1).optional(),
    email: z.string().trim().min(1).optional(),
    password: z.string().min(1),
    mfaCode: z.string().optional(),
    deviceName: z.string().optional(),
  })
  .refine((data) => Boolean(data.identifier || data.email), {
    message: "Username, email or phone number is required",
    path: ["identifier"],
  });

function normalizePhoneCandidates(raw: string): string[] {
  const trimmed = raw.trim();
  const compact = trimmed.replace(/[\s\-()]/g, "");
  const out = new Set<string>([trimmed, compact]);
  if (compact.startsWith("0") && compact.length >= 9) {
    out.add(`+263${compact.slice(1)}`);
  }
  if (compact.startsWith("263") && !compact.startsWith("+")) {
    out.add(`+${compact}`);
  }
  return Array.from(out);
}

authRouter.post("/login", authRateLimiter, validateBody(LoginSchema), async (req, res) => {
  const rawIdentifier = (req.body.identifier ?? req.body.email ?? "").trim();
  const { password, mfaCode, deviceName } = req.body;
  const normalizedLower = rawIdentifier.toLowerCase();
  const phoneCandidates = normalizePhoneCandidates(rawIdentifier);
  const ip = req.ip ?? null;
  const userAgent = req.headers["user-agent"] ?? null;

  const candidates = await prisma.user.findMany({
    where: {
      OR: [
        { email: normalizedLower },
        { username: normalizedLower },
        { phone: { in: phoneCandidates } },
      ],
    },
    include: {
      tenant: true,
      patientProfile: { select: { id: true, mrn: true } },
    },
  });

  let user = candidates[0] ?? null;
  if (candidates.length > 1) {
    for (const candidate of candidates) {
      if (await verifyPassword(password, candidate.passwordHash)) {
        user = candidate;
        break;
      }
    }
  }

  if (!user) {
    await prisma.loginHistory.create({
      data: { email: normalizedLower, success: false, ipAddress: ip, userAgent, failureReason: "USER_NOT_FOUND" },
    });
    res.status(401).json({ error: "Invalid credentials or password" });
    return;
  }

  const normalizedEmail = user.email;

  if (user.lockedUntil && user.lockedUntil > new Date()) {
    await prisma.loginHistory.create({
      data: {
        userId: user.id,
        tenantId: user.tenantId,
        email: normalizedEmail,
        success: false,
        ipAddress: ip,
        userAgent,
        failureReason: "ACCOUNT_LOCKED",
      },
    });
    res.status(423).json({ error: "Account temporarily locked due to repeated failed attempts" });
    return;
  }

  if (!user.isActive || user.suspendedAt) {
    res.status(403).json({ error: "Account is suspended or inactive" });
    return;
  }

  if (user.role !== UserRole.SAAS_SUPER_ADMIN) {
    if (!user.tenant || ["SUSPENDED", "CANCELLED", "PENDING_APPROVAL"].includes(user.tenant.status)) {
      res.status(403).json({ error: `Hospital access restricted (${user.tenant?.status ?? "UNASSIGNED"})` });
      return;
    }
  }

  const validPassword = await verifyPassword(password, user.passwordHash);
  if (!validPassword) {
    const attempts = user.failedLoginAttempts + 1;
    const lockedUntil = attempts >= 5 ? new Date(Date.now() + 15 * 60_000) : null;
    await prisma.user.update({
      where: { id: user.id },
      data: { failedLoginAttempts: attempts, lockedUntil },
    });
    await prisma.loginHistory.create({
      data: {
        userId: user.id,
        tenantId: user.tenantId,
        email: normalizedEmail,
        success: false,
        ipAddress: ip,
        userAgent,
        failureReason: "INVALID_PASSWORD",
      },
    });
    res.status(401).json({ error: "Invalid credentials or password" });
    return;
  }

  if (user.mfaEnabled && user.mfaSecretEncrypted) {
    if (!mfaCode) {
      res.status(202).json({ mfaRequired: true, message: "MFA verification code required" });
      return;
    }
    const secret = decryptSensitive(user.mfaSecretEncrypted);
    const verified = authenticator.verify({ token: mfaCode, secret });
    if (!verified) {
      await prisma.loginHistory.create({
        data: {
          userId: user.id,
          tenantId: user.tenantId,
          email: normalizedEmail,
          success: false,
          ipAddress: ip,
          userAgent,
          failureReason: "INVALID_MFA",
        },
      });
      res.status(401).json({ error: "Invalid MFA verification code" });
      return;
    }
  }

  const rawRefresh = randomToken(40);
  const expiresAt = new Date(Date.now() + env.JWT_REFRESH_TTL_DAYS * 86_400_000);

  const session = await prisma.userSession.create({
    data: {
      userId: user.id,
      tenantId: user.tenantId,
      refreshTokenHash: sha256(rawRefresh),
      deviceName: deviceName ?? "Web Browser",
      userAgent,
      ipAddress: ip,
      expiresAt,
    },
  });

  await prisma.user.update({
    where: { id: user.id },
    data: { failedLoginAttempts: 0, lockedUntil: null, lastLoginAt: new Date() },
  });

  await prisma.loginHistory.create({
    data: {
      userId: user.id,
      tenantId: user.tenantId,
      email: normalizedEmail,
      success: true,
      ipAddress: ip,
      userAgent,
    },
  });

  const accessToken = signAccessToken({
    sub: user.id,
    tenantId: user.tenantId,
    role: user.role,
    sid: session.id,
    email: user.email,
  });

  const refreshToken = signRefreshToken({ sub: user.id, sid: session.id });

  await recordAuditLog({
    tenantId: user.tenantId,
    actorId: user.id,
    actorRole: user.role,
    action: "USER_LOGIN",
    resourceType: "UserSession",
    resourceId: session.id,
    ipAddress: ip,
    userAgent,
  });

  res.json({
    accessToken,
    refreshToken,
    sessionId: session.id,
    homeRoute: ROLE_HOME_ROUTE[user.role],
    permissions: Array.from(getPermissionsForRole(user.role, user.customPermissions)),
    user: {
      id: user.id,
      email: user.email,
      firstName: user.firstName,
      lastName: user.lastName,
      role: user.role,
      tenantId: user.tenantId,
      patientId: user.patientProfile?.id ?? null,
      mfaEnabled: user.mfaEnabled,
      emailVerified: Boolean(user.emailVerifiedAt),
    },
    hospital: user.tenant
      ? {
          id: user.tenant.id,
          name: user.tenant.name,
          slug: user.tenant.slug,
          primaryColor: user.tenant.primaryColor,
          secondaryColor: user.tenant.secondaryColor,
          accentColor: user.tenant.accentColor,
          logoUrl: user.tenant.logoUrl,
          defaultCurrency: user.tenant.defaultCurrency,
        }
      : null,
  });
});

authRouter.post("/refresh", validateBody(z.object({ refreshToken: z.string().min(1) })), async (req, res) => {
  try {
    const decoded = jwt.verify(req.body.refreshToken, env.JWT_REFRESH_SECRET) as {
      sub: string;
      sid: string;
      type: string;
    };
    if (decoded.type !== "refresh") {
      res.status(401).json({ error: "Invalid refresh token" });
      return;
    }
    const session = await prisma.userSession.findUnique({
      where: { id: decoded.sid },
      include: { user: true },
    });
    if (!session || session.revokedAt || session.expiresAt < new Date()) {
      res.status(401).json({ error: "Session expired or revoked" });
      return;
    }
    await prisma.userSession.update({
      where: { id: session.id },
      data: { lastActiveAt: new Date() },
    });
    const accessToken = signAccessToken({
      sub: session.user.id,
      tenantId: session.user.tenantId,
      role: session.user.role,
      sid: session.id,
      email: session.user.email,
    });
    res.json({ accessToken });
  } catch {
    res.status(401).json({ error: "Invalid or expired refresh token" });
  }
});

authRouter.post("/logout", authenticate, async (req, res) => {
  await prisma.userSession.update({
    where: { id: req.auth!.sessionId },
    data: { revokedAt: new Date() },
  });
  await recordAuditLog({
    tenantId: req.auth!.tenantId,
    actorId: req.auth!.userId,
    actorRole: req.auth!.role,
    action: "USER_LOGOUT",
    resourceType: "UserSession",
    resourceId: req.auth!.sessionId,
  });
  res.json({ ok: true });
});

authRouter.get("/me", authenticate, async (req, res) => {
  const user = await prisma.user.findUnique({
    where: { id: req.auth!.userId },
    include: {
      tenant: true,
      branch: true,
      department: true,
      patientProfile: { select: { id: true, mrn: true } },
    },
  });
  if (!user) {
    res.status(404).json({ error: "User not found" });
    return;
  }
  res.json({
    user: {
      id: user.id,
      email: user.email,
      firstName: user.firstName,
      lastName: user.lastName,
      phone: user.phone,
      role: user.role,
      tenantId: user.tenantId,
      branch: user.branch,
      department: user.department,
      patientId: user.patientProfile?.id ?? null,
      mfaEnabled: user.mfaEnabled,
      emailVerified: Boolean(user.emailVerifiedAt),
    },
    homeRoute: ROLE_HOME_ROUTE[user.role],
    permissions: Array.from(getPermissionsForRole(user.role, user.customPermissions)),
    hospital: user.tenant,
  });
});

authRouter.get("/sessions", authenticate, async (req, res) => {
  const sessions = await prisma.userSession.findMany({
    where: { userId: req.auth!.userId, revokedAt: null },
    orderBy: { lastActiveAt: "desc" },
    select: {
      id: true,
      deviceName: true,
      userAgent: true,
      ipAddress: true,
      lastActiveAt: true,
      expiresAt: true,
      createdAt: true,
    },
  });
  res.json({ sessions, currentSessionId: req.auth!.sessionId });
});

authRouter.delete("/sessions/:sessionId", authenticate, async (req, res) => {
  const session = await prisma.userSession.findFirst({
    where: { id: String(req.params.sessionId), userId: req.auth!.userId },
  });
  if (!session) {
    res.status(404).json({ error: "Session not found" });
    return;
  }
  await prisma.userSession.update({
    where: { id: session.id },
    data: { revokedAt: new Date() },
  });
  res.json({ ok: true });
});

authRouter.get("/login-history", authenticate, async (req, res) => {
  const history = await prisma.loginHistory.findMany({
    where: { userId: req.auth!.userId },
    orderBy: { createdAt: "desc" },
    take: 30,
  });
  res.json({ history });
});

authRouter.post("/mfa/setup", authenticate, async (req, res) => {
  const secret = authenticator.generateSecret();
  const otpauthUrl = authenticator.keyuri(req.auth!.email, "HospitAI", secret);
  await prisma.user.update({
    where: { id: req.auth!.userId },
    data: { mfaSecretEncrypted: encryptSensitive(secret) },
  });
  res.json({ otpauthUrl, secret });
});

authRouter.post(
  "/mfa/enable",
  authenticate,
  validateBody(z.object({ code: z.string().min(6).max(8) })),
  async (req, res) => {
    const user = await prisma.user.findUnique({ where: { id: req.auth!.userId } });
    if (!user?.mfaSecretEncrypted) {
      res.status(400).json({ error: "Initialize MFA setup first" });
      return;
    }
    const secret = decryptSensitive(user.mfaSecretEncrypted);
    if (!authenticator.verify({ token: req.body.code, secret })) {
      res.status(400).json({ error: "Invalid MFA verification code" });
      return;
    }
    await prisma.user.update({ where: { id: user.id }, data: { mfaEnabled: true } });
    await recordAuditLog({
      tenantId: user.tenantId,
      actorId: user.id,
      actorRole: user.role,
      action: "MFA_ENABLED",
      resourceType: "User",
      resourceId: user.id,
    });
    res.json({ ok: true, mfaEnabled: true });
  }
);

authRouter.post(
  "/password-reset/request",
  authRateLimiter,
  validateBody(z.object({ email: z.string().email() })),
  async (req, res) => {
    const user = await prisma.user.findUnique({ where: { email: req.body.email.trim().toLowerCase() } });
    let devToken: string | undefined;
    if (user) {
      const rawToken = randomToken(24);
      await prisma.user.update({
        where: { id: user.id },
        data: {
          passwordResetHash: sha256(rawToken),
          passwordResetExpires: new Date(Date.now() + 3600_000),
        },
      });
      if (env.NODE_ENV !== "production") {
        devToken = rawToken;
      }
    }
    res.json({
      ok: true,
      message: "If an account exists, a password reset link has been issued.",
      ...(devToken ? { devResetToken: devToken } : {}),
    });
  }
);

authRouter.post(
  "/password-reset/confirm",
  validateBody(z.object({ token: z.string().min(10), newPassword: z.string().min(8) })),
  async (req, res) => {
    const tokenHash = sha256(req.body.token);
    const user = await prisma.user.findFirst({
      where: {
        passwordResetHash: tokenHash,
        passwordResetExpires: { gt: new Date() },
      },
    });
    if (!user) {
      res.status(400).json({ error: "Invalid or expired reset token" });
      return;
    }
    await prisma.user.update({
      where: { id: user.id },
      data: {
        passwordHash: await hashPassword(req.body.newPassword),
        passwordResetHash: null,
        passwordResetExpires: null,
        failedLoginAttempts: 0,
        lockedUntil: null,
      },
    });
    await prisma.userSession.updateMany({
      where: { userId: user.id, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    res.json({ ok: true });
  }
);

authRouter.post(
  "/verify-email",
  validateBody(z.object({ token: z.string().min(8) })),
  async (req, res) => {
    const user = await prisma.user.findFirst({
      where: { emailVerifyTokenHash: sha256(req.body.token) },
    });
    if (!user) {
      res.status(400).json({ error: "Invalid verification token" });
      return;
    }
    await prisma.user.update({
      where: { id: user.id },
      data: { emailVerifiedAt: new Date(), emailVerifyTokenHash: null },
    });
    res.json({ ok: true });
  }
);

authRouter.post(
  "/invitations",
  authenticate,
  requirePermission("hospital:users:manage"),
  validateBody(
    z.object({
      email: z.string().email(),
      role: z.nativeEnum(UserRole),
      branchId: z.string().uuid().optional(),
      departmentId: z.string().uuid().optional(),
    })
  ),
  async (req, res) => {
    if (req.body.role === UserRole.SAAS_SUPER_ADMIN) {
      res.status(403).json({ error: "Cannot invite SaaS Super Admin from a hospital tenant" });
      return;
    }
    const rawToken = randomToken(24);
    const invitation = await prisma.userInvitation.create({
      data: {
        tenantId: req.auth!.tenantId!,
        email: req.body.email.trim().toLowerCase(),
        role: req.body.role,
        branchId: req.body.branchId,
        departmentId: req.body.departmentId,
        invitedById: req.auth!.userId,
        tokenHash: sha256(rawToken),
        expiresAt: new Date(Date.now() + 7 * 86_400_000),
      },
    });
    await recordAuditLog({
      tenantId: req.auth!.tenantId,
      actorId: req.auth!.userId,
      actorRole: req.auth!.role,
      action: "USER_INVITED",
      resourceType: "UserInvitation",
      resourceId: invitation.id,
      detailsJson: { email: invitation.email, role: invitation.role },
    });
    res.status(201).json({ invitationId: invitation.id, inviteToken: rawToken });
  }
);

authRouter.post(
  "/invitations/accept",
  validateBody(
    z.object({
      token: z.string().min(10),
      firstName: z.string().min(1),
      lastName: z.string().min(1),
      password: z.string().min(8),
      phone: z.string().optional(),
    })
  ),
  async (req, res) => {
    const invite = await prisma.userInvitation.findFirst({
      where: {
        tokenHash: sha256(req.body.token),
        acceptedAt: null,
        expiresAt: { gt: new Date() },
      },
    });
    if (!invite) {
      res.status(400).json({ error: "Invalid or expired invitation" });
      return;
    }
    const passwordHash = await hashPassword(req.body.password);
    const user = await prisma.user.create({
      data: {
        tenantId: invite.tenantId,
        branchId: invite.branchId,
        departmentId: invite.departmentId,
        email: invite.email,
        passwordHash,
        firstName: req.body.firstName,
        lastName: req.body.lastName,
        phone: req.body.phone,
        role: invite.role,
        emailVerifiedAt: new Date(),
      },
    });
    await prisma.userInvitation.update({
      where: { id: invite.id },
      data: { acceptedAt: new Date() },
    });
    res.status(201).json({ ok: true, userId: user.id, email: user.email, role: user.role });
  }
);

authRouter.post(
  "/patient-register",
  authRateLimiter,
  validateBody(
    z.object({
      hospitalSlug: z.string().min(2),
      firstName: z.string().min(1),
      lastName: z.string().min(1),
      username: z.string().min(3).regex(/^[a-zA-Z0-9._-]+$/).optional(),
      email: z.string().email(),
      phone: z.string().min(6),
      password: z.string().min(8),
      dateOfBirth: z.string(),
      gender: z.enum(["MALE", "FEMALE", "OTHER", "UNSPECIFIED"]).default("UNSPECIFIED"),
      nationalId: z.string().optional(),
    })
  ),
  async (req, res) => {
    const tenant = await prisma.tenant.findUnique({ where: { slug: req.body.hospitalSlug } });
    if (!tenant || !["ACTIVE", "TRIAL"].includes(tenant.status)) {
      res.status(404).json({ error: "Hospital not found or not active" });
      return;
    }
    const email = req.body.email.trim().toLowerCase();
    const username = req.body.username ? req.body.username.trim().toLowerCase() : null;
    const existing = await prisma.user.findFirst({
      where: { OR: [{ email }, ...(username ? [{ username }] : [])] },
    });
    if (existing) {
      res.status(409).json({ error: "An account with this email or username already exists" });
      return;
    }
    const mrn = `MRN-${tenant.code}-${Date.now().toString().slice(-6)}`;
    const passwordHash = await hashPassword(req.body.password);

    const created = await prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          tenantId: tenant.id,
          username,
          email,
          passwordHash,
          firstName: req.body.firstName,
          lastName: req.body.lastName,
          phone: req.body.phone,
          role: UserRole.PATIENT,
          emailVerifiedAt: new Date(),
        },
      });
      const patient = await tx.patient.create({
        data: {
          tenantId: tenant.id,
          userId: user.id,
          mrn,
          firstName: req.body.firstName,
          lastName: req.body.lastName,
          dateOfBirth: new Date(req.body.dateOfBirth),
          gender: req.body.gender,
          nationalId: req.body.nationalId,
          phone: req.body.phone,
          email,
        },
      });
      return { user, patient };
    });

    res.status(201).json({
      ok: true,
      userId: created.user.id,
      patientId: created.patient.id,
      mrn: created.patient.mrn,
      hospitalName: tenant.name,
    });
  }
);
