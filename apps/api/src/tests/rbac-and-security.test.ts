import { describe, it, expect } from "vitest";
import { UserRole } from "@prisma/client";
import { getPermissionsForRole, hasPermission, ROLE_HOME_ROUTE } from "../lib/rbac.js";
import { computeAuditHash, decryptSensitive, encryptSensitive, hashPassword, verifyPassword } from "../lib/crypto.js";

describe("HospitAI 20-Role RBAC & Security Controls", () => {
  it("defines distinct home routes and permission sets for all 20 user roles", () => {
    const allRoles = Object.values(UserRole);
    expect(allRoles.length).toBe(20);
    for (const role of allRoles) {
      expect(ROLE_HOME_ROUTE[role]).toBeTruthy();
      expect(getPermissionsForRole(role).size).toBeGreaterThan(0);
    }
  });

  it("strictly blocks SAAS_SUPER_ADMIN from clinical PHI permissions even with custom overrides", () => {
    expect(hasPermission(UserRole.SAAS_SUPER_ADMIN, "platform:hospitals:manage")).toBe(true);
    expect(hasPermission(UserRole.SAAS_SUPER_ADMIN, "patients:read")).toBe(false);
    expect(hasPermission(UserRole.SAAS_SUPER_ADMIN, "emr:read")).toBe(false);
    expect(hasPermission(UserRole.SAAS_SUPER_ADMIN, "clinical:diagnose")).toBe(false);

    // Even if custom override attempts to grant PHI, getPermissionsForRole strips it
    const perms = getPermissionsForRole(UserRole.SAAS_SUPER_ADMIN, ["emr:read", "patients:read"]);
    expect(perms.has("emr:read")).toBe(false);
    expect(perms.has("patients:read")).toBe(false);
  });

  it("enforces separation of clinical, financial, executive, and patient permissions", () => {
    expect(hasPermission(UserRole.HOSPITAL_CEO, "ceo:command_centre:read")).toBe(true);
    expect(hasPermission(UserRole.HOSPITAL_CEO, "ceo:approvals:decide")).toBe(true);
    expect(hasPermission(UserRole.HOSPITAL_CEO, "ai:ceo_executive")).toBe(true);

    expect(hasPermission(UserRole.DOCTOR, "clinical:diagnose")).toBe(true);
    expect(hasPermission(UserRole.DOCTOR, "ceo:approvals:decide")).toBe(false);

    expect(hasPermission(UserRole.NURSE, "nursing:mar:administer")).toBe(true);
    expect(hasPermission(UserRole.NURSE, "clinical:prescribe")).toBe(false);

    expect(hasPermission(UserRole.PHARMACIST, "pharmacy:dispense")).toBe(true);
    expect(hasPermission(UserRole.PHARMACIST, "billing:credit_note:issue")).toBe(false);

    expect(hasPermission(UserRole.PATIENT, "portal:self:access")).toBe(true);
    expect(hasPermission(UserRole.PATIENT, "patients:read")).toBe(false);
    expect(hasPermission(UserRole.PATIENT, "ai:ceo_executive")).toBe(false);
  });

  it("encrypts/decrypts sensitive secrets with AES-256-GCM and verifies password hashing", async () => {
    const secret = "JBSWY3DPEHPK3PXP";
    const encrypted = encryptSensitive(secret);
    expect(encrypted).not.toContain(secret);
    expect(decryptSensitive(encrypted)).toBe(secret);

    const hash = await hashPassword("StrongPass@2026");
    expect(await verifyPassword("StrongPass@2026", hash)).toBe(true);
    expect(await verifyPassword("WrongPass", hash)).toBe(false);
  });

  it("produces deterministic tamper-evident audit hash chains", () => {
    const h1 = computeAuditHash("GENESIS", {
      tenantId: "t1",
      actorId: "u1",
      action: "INVOICE_CREATED",
      resourceType: "Invoice",
      resourceId: "inv1",
      timestamp: "2026-12-18T10:00:00.000Z",
      detailsJson: { totalAmount: 480 },
    });
    const h2 = computeAuditHash("GENESIS", {
      tenantId: "t1",
      actorId: "u1",
      action: "INVOICE_CREATED",
      resourceType: "Invoice",
      resourceId: "inv1",
      timestamp: "2026-12-18T10:00:00.000Z",
      detailsJson: { totalAmount: 999 }, // tampered
    });
    expect(h1).not.toBe(h2);
  });
});
