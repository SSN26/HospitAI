#!/usr/bin/env sh
set -eu

BACKUP_DIR="${BACKUP_DIR:-./backups}"
RETENTION_DAYS="${RETENTION_DAYS:-30}"
POSTGRES_HOST="${POSTGRES_HOST:-localhost}"
POSTGRES_PORT="${POSTGRES_PORT:-5433}"
POSTGRES_DB="${POSTGRES_DB:-hospitai}"
POSTGRES_USER="${POSTGRES_USER:-hospitai}"
TIMESTAMP="$(date -u +%Y%m%dT%H%M%SZ)"
OUT_FILE="${BACKUP_DIR}/hospitai_${POSTGRES_DB}_${TIMESTAMP}.sql.gz"

mkdir -p "${BACKUP_DIR}"
pg_dump -h "${POSTGRES_HOST}" -p "${POSTGRES_PORT}" -U "${POSTGRES_USER}" -d "${POSTGRES_DB}" --format=plain --no-owner | gzip -9 > "${OUT_FILE}"

# Generate SHA-256 checksum for backup integrity verification
sha256sum "${OUT_FILE}" > "${OUT_FILE}.sha256"

# Enforce retention policy
find "${BACKUP_DIR}" -type f -name "hospitai_*.sql.gz*" -mtime +"${RETENTION_DAYS}" -delete

echo "Backup complete: ${OUT_FILE}"
