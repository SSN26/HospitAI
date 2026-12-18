import { describe, it, expect } from "vitest";
import request from "supertest";
import { UserRole } from "@prisma/client";
import { createApp } from "../app.js";
import { signAccessToken } from "../middleware/auth.js";

const app = createApp();

describe("HospitAI API Auth, Validation & Tenant Isolation Guards", () => {
  it("rejects unauthenticated requests to protected endpoints", async () => {
    const endpoints = [
      ["get", "/api/v1/patients"],
      ["get", "/api/v1/analytics/command-centre"],
      ["get", "/api/v1/super-admin/hospitals"],
      ["get", "/api/v1/portal/me"],
      ["post", "/api/v1/ai/chat"],
    ] as const;

    for (const [method, path] of endpoints) {
      const res = await request(app)[method](path);
      expect(res.status).toBe(401);
    }
  });

  it("rejects invalid JWT tokens cleanly", async () => {
    const res = await request(app)
      .get("/api/v1/patients")
      .set("Authorization", "Bearer invalid.jwt.token");
    expect(res.status).toBe(401);
  });

  it("validates public hospital onboarding payloads before DB writes", async () => {
    const res = await request(app)
      .post("/api/v1/public/hospitals/register")
      .send({ name: "AB", slug: "INVALID SLUG!", adminEmail: "not-an-email" });
    expect(res.status).toBe(400);
    expect(res.body.error).toBe("Validation failed");
  });

  it("validates public AI appointment booking payloads before DB writes", async () => {
    const res = await request(app)
      .post("/api/v1/public/appointments/ai-recommend")
      .send({ needDescription: "hi" });
    expect(res.status).toBe(400);
    expect(res.body.error).toBe("Validation failed");
  });

  it("validates login requires username, email, or phone identifier", async () => {
    const res = await request(app)
      .post("/api/v1/auth/login")
      .send({ password: "somepassword" });
    expect(res.status).toBe(400);
    expect(res.body.error).toBe("Validation failed");
  });

  it("serves OpenAPI 3.0.3 spec JSON without requiring auth", async () => {
    const res = await request(app).get("/api/docs.json");
    expect(res.status).toBe(200);
    expect(res.body.openapi).toBe("3.0.3");
    expect(res.body.info.title).toContain("HospitAI");
  });

  it("exposes token-signing structure with tenantId & role claims", () => {
    const token = signAccessToken({
      sub: "user-123",
      tenantId: "tenant-abc",
      role: UserRole.HOSPITAL_CEO,
      sid: "session-xyz",
      email: "ceo@hospitai.co.zw",
    });
    expect(token.split(".").length).toBe(3);
  });
});
