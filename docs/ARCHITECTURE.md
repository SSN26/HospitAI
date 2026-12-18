# HospitAI System Architecture

HospitAI is a modular multi-tenant SaaS Hospital Operating System composed of three primary services behind Nginx:

1. **Web Client (`apps/web`, port 3100)**: Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS v4, and Recharts. Provides dedicated, RBAC-gated workspaces for all 20 roles, including the **AI Hospital CEO Command Centre**, **SaaS Super Admin HQ**, clinical workbenches, and the **Patient Portal**.
2. **Core API & Realtime Hub (`apps/api`, port 4100)**: Node.js, TypeScript, Express 5, WebSockets (`/ws`), Prisma ORM, PostgreSQL 16 (with Row-Level Security policies), and Redis 7. Serves REST endpoints under `/api/v1/*` and OpenAPI Swagger documentation at `/api/docs`.
3. **HospitAI Intelligence (`apps/ai-engine`, port 8100)**: Python FastAPI orchestration engine hosting 10 specialised AI agents, pluggable LLM provider adapters (`deterministic`, `openai`, `anthropic`, `ollama`), Voice safety guard, and Scikit-learn / XGBoost ML models.

## Multi-Tenancy Isolation Model
- **Application Layer**: Every tenant-scoped request validates the JWT `tenantId`, active `UserSession`, user suspension state, and hospital status (`ACTIVE` / `TRIAL`), and rejects mismatched `X-Tenant-Id` headers.
- **Database Layer**: `withTenantContext()` runs inside a PostgreSQL transaction setting `app.current_tenant_id` and `app.current_role`, enforced by Row-Level Security policies in `apps/api/prisma/rls/enable_rls.sql`.
- **Platform Admin Separation**: `SAAS_SUPER_ADMIN` accounts cannot access clinical PHI tables or permissions.
