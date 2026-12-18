import { Prisma, PrismaClient, UserRole } from "@prisma/client";

const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

export const prisma =
  globalForPrisma.prisma ??
  new PrismaClient({
    log: process.env.NODE_ENV === "development" ? ["warn", "error"] : ["error"],
  });

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = prisma;
}

/**
 * Executes database work inside a transaction with PostgreSQL session GUCs set
 * for Row-Level Security enforcement (`app.current_tenant_id`, `app.current_role`).
 */
export async function withTenantContext<T>(
  tenantId: string | null,
  role: UserRole | string,
  fn: (tx: Prisma.TransactionClient) => Promise<T>
): Promise<T> {
  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT set_config('app.current_tenant_id', ${tenantId ?? ""}, true)`;
    await tx.$executeRaw`SELECT set_config('app.current_role', ${String(role)}, true)`;
    return fn(tx);
  });
}
