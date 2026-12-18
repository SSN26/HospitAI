# HospitAI

**Enterprise Multi-Tenant AI-Powered Hospital Operating System (`HospitAI Intelligence`)**

HospitAI enables hospitals, private clinics, medical centres, and multi-branch healthcare groups to digitise, automate, monitor, and intelligently manage their clinical, operational, and financial operations. Initially tailored for Zimbabwe (multi-currency USD/ZiG/ZAR, Medical Aid claims, EcoCash/OneMoney/Paynow interfaces, Cyber & Data Protection Act readiness) and architected for pan-African and international expansion.

## Architecture

- **`apps/web`** — Next.js 16 + React 19 + TypeScript + Tailwind CSS + Recharts (20 role-specific portals, **Hospital CEO Command Centre**, Super Admin HQ, Patient Portal, Voice AI console).
- **`apps/api`** — Node.js + TypeScript + Express + WebSockets + Prisma ORM + PostgreSQL 16 (Row-Level Security) + Redis 7.
- **`apps/ai-engine`** — Python 3.13 + FastAPI + **HospitAI Intelligence** (10 specialised AI agents, pluggable LLM providers, Voice STT/TTS, Scikit-learn/XGBoost ML models for forecasting, anomaly detection, and bottleneck prediction).
- **`deploy/`** — Nginx reverse proxy, automated PostgreSQL backup & disaster recovery scripts.
- **`docs/`** — Architecture, Deployment, Security & Compliance, Admin Guide, User Guide, and External Integration specs.

## Local Quickstart (Development)

```bash
# 1. Start PostgreSQL (port 5433) and Redis (port 6380)
docker compose -f docker-compose.dev.yml up -d

# 2. Install dependencies
npm run install:all

# 3. Configure environment
cp .env.development.example .env

# 4. Run Prisma migrations + PostgreSQL RLS setup + seed demo hospitals
npm run db:deploy
npm run db:seed

# 5. Start API (:4100), AI Engine (:8100), and Web (:3100)
npm run dev
```

## Documentation

- [Architecture](./docs/ARCHITECTURE.md)
- [Deployment](./docs/DEPLOYMENT.md)
- [Security & Compliance](./docs/SECURITY_COMPLIANCE.md)
- [Integrations](./docs/INTEGRATIONS.md)
- [Admin Guide](./docs/ADMIN_GUIDE.md)
- [User Guide](./docs/USER_GUIDE.md)
- [Development Status](./DEVELOPMENT_STATUS.md)
