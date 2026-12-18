import { NextFunction, Request, Response } from "express";
import jwt from "jsonwebtoken";
import { TenantStatus, UserRole } from "@prisma/client";
import { env } from "../config/env.js";
import { prisma } from "../config/prisma.js";
import { AppPermission, hasPermission } from "../lib/rbac.js";

export interface AuthContext {
  userId: string;
  tenantId: string | null;
  role: UserRole;
  sessionId: string;
  email: string;
  customPermissions: string[];
  patientId?: string | null;
}

declare global {
  namespace Express {
    interface Request {
      auth?: AuthContext;
    }
  }
}

export interface AccessTokenPayload {
  sub: string;
  tenantId: string | null;
  role: UserRole;
  sid: string;
  email: string;
  type: "access";
}

export function signAccessToken(payload: Omit<AccessTokenPayload, "type">): string {
  return jwt.sign({ ...payload, type: "access" }, env.JWT_ACCESS_SECRET, {
    expiresIn: `${env.JWT_ACCESS_TTL_MINUTES}m`,
  });
}

export function signRefreshToken(payload: { sub: string; sid: string }): string {
  return jwt.sign({ ...payload, type: "refresh" }, env.JWT_REFRESH_SECRET, {
    expiresIn: `${env.JWT_REFRESH_TTL_DAYS}d`,
  });
}

export async function authenticate(req: Request, res: Response, next: NextFunction): Promise<void> {
  const header = req.headers.authorization;
  const token = header?.startsWith("Bearer ") ? header.slice(7).trim() : null;

  if (!token) {
    res.status(401).json({ error: "Authentication required" });
    return;
  }

  try {
    const decoded = jwt.verify(token, env.JWT_ACCESS_SECRET) as AccessTokenPayload;
    if (decoded.type !== "access") {
      res.status(401).json({ error: "Invalid token type" });
      return;
    }

    const session = await prisma.userSession.findUnique({
      where: { id: decoded.sid },
      include: {
        user: {
          include: {
            tenant: true,
            patientProfile: { select: { id: true } },
          },
        },
      },
    });

    if (!session || session.revokedAt || session.expiresAt < new Date()) {
      res.status(401).json({ error: "Session expired or revoked" });
      return;
    }

    const user = session.user;
    if (!user.isActive || user.suspendedAt) {
      res.status(403).json({ error: "Account is suspended or inactive" });
      return;
    }

    if (user.role !== UserRole.SAAS_SUPER_ADMIN) {
      if (!user.tenant) {
        res.status(403).json({ error: "No hospital tenant assigned to account" });
        return;
      }
      if (
        user.tenant.status === TenantStatus.SUSPENDED ||
        user.tenant.status === TenantStatus.CANCELLED ||
        user.tenant.status === TenantStatus.PENDING_APPROVAL
      ) {
        res.status(403).json({
          error: `Hospital access restricted (${user.tenant.status})`,
        });
        return;
      }
    }

    // Enforce explicit tenant header mismatch protection
    const headerTenantId = req.headers["x-tenant-id"];
    if (
      typeof headerTenantId === "string" &&
      headerTenantId.length > 0 &&
      user.role !== UserRole.SAAS_SUPER_ADMIN &&
      headerTenantId !== user.tenantId
    ) {
      res.status(403).json({ error: "Cross-tenant access denied" });
      return;
    }

    req.auth = {
      userId: user.id,
      tenantId: user.tenantId,
      role: user.role,
      sessionId: session.id,
      email: user.email,
      customPermissions: user.customPermissions ?? [],
      patientId: user.patientProfile?.id ?? null,
    };

    next();
  } catch {
    res.status(401).json({ error: "Invalid or expired access token" });
  }
}

export function requirePermission(permission: AppPermission) {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!req.auth) {
      res.status(401).json({ error: "Authentication required" });
      return;
    }
    if (!hasPermission(req.auth.role, permission, req.auth.customPermissions)) {
      res.status(403).json({
        error: "Forbidden: insufficient permissions",
        requiredPermission: permission,
      });
      return;
    }
    next();
  };
}

export function requireRoles(...roles: UserRole[]) {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!req.auth) {
      res.status(401).json({ error: "Authentication required" });
      return;
    }
    if (!roles.includes(req.auth.role)) {
      res.status(403).json({ error: "Forbidden: role not authorized" });
      return;
    }
    next();
  };
}

export function requireTenantScope(req: Request, res: Response, next: NextFunction): void {
  if (!req.auth) {
    res.status(401).json({ error: "Authentication required" });
    return;
  }
  if (req.auth.role === UserRole.SAAS_SUPER_ADMIN) {
    res.status(403).json({
      error: "Platform super administrators cannot directly access hospital clinical/tenant operational records",
    });
    return;
  }
  if (!req.auth.tenantId) {
    res.status(403).json({ error: "Tenant context is required" });
    return;
  }
  next();
}
