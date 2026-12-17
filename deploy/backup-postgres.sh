#!/usr/bin/env bash
# Blossomé Clinic — Encrypted Daily PostgreSQL Backup Script (CT-Supabase)
set -euo pipefail

BACKUP_DIR="/var/backups/blossome-postgres"
RETENTION_DAYS=30
TIMESTAMP="$(date +%Y%m%d_%H%M%S)"
FILENAME="blossome_db_${TIMESTAMP}.sql.gz.gpg"

mkdir -p "${BACKUP_DIR}"
chmod 700 "${BACKUP_DIR}"

# Requires GPG_BACKUP_PASSPHRASE and SUPABASE_DB_URL in /etc/blossome/backup.env
source /etc/blossome/backup.env

pg_dump "${SUPABASE_DB_URL}" --no-owner --no-acl \
  | gzip -9 \
  | gpg --batch --yes --passphrase "${GPG_BACKUP_PASSPHRASE}" --symmetric --cipher-algo AES256 \
    -o "${BACKUP_DIR}/${FILENAME}"

find "${BACKUP_DIR}" -type f -name "*.gpg" -mtime "+${RETENTION_DAYS}" -delete

echo "[$(date -Iseconds)] Backup completed: ${BACKUP_DIR}/${FILENAME}"
