import { prisma } from "../config/prisma.js";
import { computeAuditHash } from "./crypto.js";

export interface AuditInput {
  tenantId?: string | null;
  actorId?: string | null;
  actorRole?: string | null;
  action: string;
  resourceType: string;
  resourceId?: string | null;
  ipAddress?: string | null;
  userAgent?: string | null;
  detailsJson?: Record<string, unknown> | null;
}

export async function recordAuditLog(input: AuditInput): Promise<void> {
  try {
    const last = await prisma.auditLog.findFirst({
      orderBy: { createdAt: "desc" },
      select: { entryHash: true },
    });
    const prevHash = last?.entryHash ?? "GENESIS_HOSPITAI_AUDIT_CHAIN";
    const now = new Date();
    const entryHash = computeAuditHash(prevHash, {
      tenantId: input.tenantId ?? null,
      actorId: input.actorId ?? null,
      action: input.action,
      resourceType: input.resourceType,
      resourceId: input.resourceId ?? null,
      timestamp: now.toISOString(),
      detailsJson: input.detailsJson ?? null,
    });

    await prisma.auditLog.create({
      data: {
        tenantId: input.tenantId ?? null,
        actorId: input.actorId ?? null,
        actorRole: input.actorRole ?? null,
        action: input.action,
        resourceType: input.resourceType,
        resourceId: input.resourceId ?? null,
        ipAddress: input.ipAddress ?? null,
        userAgent: input.userAgent ?? null,
        detailsJson: (input.detailsJson as any) ?? undefined,
        prevHash,
        entryHash,
        createdAt: now,
      },
    });
  } catch (err) {
    console.error("[AUDIT_LOG_ERROR]", err);
  }
}

export async function recordDataAccess(input: {
  tenantId: string;
  userId: string;
  patientId: string;
  resource: string;
  purpose?: string;
  ipAddress?: string;
}): Promise<void> {
  try {
    await prisma.dataAccessLog.create({
      data: {
        tenantId: input.tenantId,
        userId: input.userId,
        patientId: input.patientId,
        resource: input.resource,
        purpose: input.purpose ?? "CLINICAL_CARE",
        ipAddress: input.ipAddress ?? null,
      },
    });
  } catch (err) {
    console.error("[DATA_ACCESS_LOG_ERROR]", err);
  }
}
