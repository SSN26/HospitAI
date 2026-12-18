import express from "express";
import cors from "cors";
import helmet from "helmet";
import cookieParser from "cookie-parser";
import swaggerUi from "swagger-ui-express";
import { env } from "./config/env.js";
import { prisma } from "./config/prisma.js";
import { cache } from "./config/redis.js";
import { openApiSpec } from "./docs/openapi.js";
import { createRateLimiter, errorHandler } from "./middleware/security.js";
import { authRouter } from "./modules/auth/auth.routes.js";
import { tenantsRouter } from "./modules/tenants/tenants.routes.js";
import { publicBookingRouter } from "./modules/appointments/publicBooking.routes.js";
import { superAdminRouter } from "./modules/super-admin/superAdmin.routes.js";
import { patientsRouter } from "./modules/patients/patients.routes.js";
import { appointmentsRouter } from "./modules/appointments/appointments.routes.js";
import { emrRouter } from "./modules/emr/emr.routes.js";
import { nursingRouter } from "./modules/nursing/nursing.routes.js";
import { inpatientRouter } from "./modules/inpatient/inpatient.routes.js";
import { labRouter } from "./modules/lab/lab.routes.js";
import { radiologyRouter } from "./modules/radiology/radiology.routes.js";
import { pharmacyRouter } from "./modules/pharmacy/pharmacy.routes.js";
import { billingRouter } from "./modules/billing/billing.routes.js";
import { insuranceRouter } from "./modules/insurance/insurance.routes.js";
import { hrRouter } from "./modules/hr/hr.routes.js";
import { procurementRouter } from "./modules/procurement/procurement.routes.js";
import { telemedicineRouter } from "./modules/telemedicine/telemedicine.routes.js";
import { patientPortalRouter } from "./modules/patient-portal/patientPortal.routes.js";
import { analyticsRouter } from "./modules/analytics/analytics.routes.js";
import { aiGatewayRouter } from "./modules/ai-gateway/aiGateway.routes.js";

export function createApp() {
  const app = express();

  app.use(helmet());
  app.use(
    cors({
      origin: env.NODE_ENV === "production" ? [env.APP_URL] : true,
      credentials: true,
    })
  );
  app.use(express.json({ limit: "2mb" }));
  app.use(cookieParser());
  app.use(createRateLimiter({ windowMs: 60_000, max: 300, keyPrefix: "global" }));

  app.get("/health", async (_req, res) => {
    try {
      await prisma.$queryRaw`SELECT 1`;
      const redisStatus = await cache.health();
      res.json({
        status: "ok",
        service: "hospitai-api",
        database: "connected",
        redis: redisStatus,
        timestamp: new Date().toISOString(),
      });
    } catch {
      res.status(503).json({ status: "degraded", service: "hospitai-api" });
    }
  });

  app.use("/api/docs", swaggerUi.serve, swaggerUi.setup(openApiSpec));
  app.get("/api/docs.json", (_req, res) => res.json(openApiSpec));

  // Public & Core Routes
  app.use("/api/v1/auth", authRouter);
  app.use("/api/v1/public", publicBookingRouter);
  app.use("/api/v1", tenantsRouter);
  app.use("/api/v1/super-admin", superAdminRouter);

  // Hospital Operations Modules
  app.use("/api/v1/patients", patientsRouter);
  app.use("/api/v1/appointments", appointmentsRouter);
  app.use("/api/v1/emr", emrRouter);
  app.use("/api/v1/nursing", nursingRouter);
  app.use("/api/v1/inpatient", inpatientRouter);
  app.use("/api/v1/lab", labRouter);
  app.use("/api/v1/radiology", radiologyRouter);
  app.use("/api/v1/pharmacy", pharmacyRouter);
  app.use("/api/v1/billing", billingRouter);
  app.use("/api/v1/insurance", insuranceRouter);
  app.use("/api/v1/hr", hrRouter);
  app.use("/api/v1/procurement", procurementRouter);
  app.use("/api/v1/telemedicine", telemedicineRouter);
  app.use("/api/v1/portal", patientPortalRouter);

  // CEO Command Centre, Analytics & HospitAI Intelligence
  app.use("/api/v1/analytics", analyticsRouter);
  app.use("/api/v1/ai", aiGatewayRouter);

  app.use(errorHandler);
  return app;
}
