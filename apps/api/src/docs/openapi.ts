import { env } from "../config/env.js";

export const openApiSpec = {
  openapi: "3.0.3",
  info: {
    title: "HospitAI Enterprise Hospital Operating System API",
    version: "1.0.0",
    description:
      "Multi-tenant SaaS Hospital Management, EMR (HL7 FHIR R4), Pharmacy, Laboratory, Billing, Insurance, and HospitAI Intelligence API.",
  },
  servers: [{ url: `http://localhost:${env.API_PORT}`, description: "Local / Active API" }],
  components: {
    securitySchemes: {
      bearerAuth: { type: "http", scheme: "bearer", bearerFormat: "JWT" },
    },
  },
  security: [{ bearerAuth: [] }],
  paths: {
    "/health": { get: { summary: "Service health check", responses: { "200": { description: "OK" } } } },
    "/api/v1/auth/login": { post: { summary: "Authenticate user with optional MFA", responses: { "200": { description: "JWT tokens + role context" } } } },
    "/api/v1/public/hospitals/register": { post: { summary: "Submit new hospital onboarding application", responses: { "201": { description: "Pending approval" } } } },
    "/api/v1/super-admin/hospitals": { get: { summary: "List all hospital tenants (Super Admin only)", responses: { "200": { description: "Hospitals list" } } } },
    "/api/v1/patients": { get: { summary: "Search hospital patients (tenant-isolated)", responses: { "200": { description: "Patients" } } } },
    "/api/v1/emr/patients/{patientId}/fhir-bundle": { get: { summary: "Export HL7 FHIR R4 Bundle", responses: { "200": { description: "FHIR Bundle" } } } },
    "/api/v1/analytics/command-centre": { get: { summary: "CEO Command Centre live database KPIs", responses: { "200": { description: "Snapshot" } } } },
    "/api/v1/analytics/export/pdf": { get: { summary: "Export live Executive Report (PDF)", responses: { "200": { description: "application/pdf" } } } },
    "/api/v1/analytics/export/excel": { get: { summary: "Export live Executive Report (Excel .xlsx)", responses: { "200": { description: "xlsx workbook" } } } },
    "/api/v1/ai/chat": { post: { summary: "Invoke one of 10 specialised HospitAI Intelligence agents", responses: { "200": { description: "Grounded agent response" } } } },
    "/api/v1/ai/approvals": { get: { summary: "List pending executive approval requests", responses: { "200": { description: "Approvals" } } } },
  },
};
