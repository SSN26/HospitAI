# HospitAI Deployment & Operations Guide

## Environments
- **Development**: `.env.development.example` + `docker-compose.dev.yml` (Postgres `:5433`, Redis `:6380`).
- **Staging**: `.env.staging.example`.
- **Production**: `.env.production.example` + `docker-compose.prod.yml` (includes Nginx TLS reverse proxy).

## Production Startup
```bash
cp .env.production.example .env.production
# Populate strong secrets & database/Redis credentials in .env.production
docker compose -f docker-compose.prod.yml up -d --build
```

## Database Migrations & RLS
```bash
npm --prefix apps/api run db:deploy
psql "$DATABASE_URL" -f apps/api/prisma/rls/enable_rls.sql
```

## Automated Backups & Disaster Recovery
- Backup: `./deploy/scripts/backup-postgres.sh` (creates gzipped SQL dump + SHA-256 checksum, enforces 30-day retention).
- Restore: `./deploy/scripts/restore-postgres.sh backups/<archive>.sql.gz`.
