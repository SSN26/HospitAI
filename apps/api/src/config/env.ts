import { z } from "zod";

const EnvSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "staging", "production"]).default("development"),
  API_PORT: z.coerce.number().int().positive().default(4100),
  APP_URL: z.string().default("http://localhost:3100"),
  DATABASE_URL: z
    .string()
    .min(1)
    .default("postgresql://hospitai:hospitai_dev_password@localhost:5433/hospitai?schema=public"),
  REDIS_URL: z.string().default("redis://localhost:6380"),
  JWT_ACCESS_SECRET: z
    .string()
    .min(16)
    .default("hospitai-dev-jwt-access-secret-minimum-32-characters"),
  JWT_REFRESH_SECRET: z
    .string()
    .min(16)
    .default("hospitai-dev-jwt-refresh-secret-minimum-32-characters"),
  JWT_ACCESS_TTL_MINUTES: z.coerce.number().int().positive().default(30),
  JWT_REFRESH_TTL_DAYS: z.coerce.number().int().positive().default(7),
  DATA_ENCRYPTION_KEY: z
    .string()
    .min(32)
    .default("0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef"),
  AI_ENGINE_URL: z.string().default("http://localhost:8100"),
  AI_ENGINE_SHARED_SECRET: z.string().default("hospitai-dev-internal-secret-change-in-prod"),
  LOG_LEVEL: z.string().default("info"),
});

export const env = EnvSchema.parse(process.env);

export function assertProductionSecrets(): void {
  if (env.NODE_ENV === "production") {
    const insecure = [
      env.JWT_ACCESS_SECRET.includes("dev"),
      env.JWT_REFRESH_SECRET.includes("dev"),
      env.AI_ENGINE_SHARED_SECRET.includes("dev"),
      env.DATA_ENCRYPTION_KEY.startsWith("0123456789"),
    ];
    if (insecure.some(Boolean)) {
      throw new Error("Refusing to boot in production with default/development secrets");
    }
  }
}
