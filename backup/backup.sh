#!/bin/sh
# Database backup script — runs inside the backup container.
# Produces daily gzipped pg_dump files and prunes old backups.
set -eu

BACKUP_DIR="/backups"
RETENTION_DAYS="${BACKUP_RETENTION_DAYS:-7}"
TIMESTAMP=$(date +%Y%m%d_%H%M%S)
FILENAME="tracker_${TIMESTAMP}.sql.gz"

echo "[backup] Starting backup at $(date -Iseconds)"

# pg_dump uses PGHOST/PGUSER/PGPASSWORD/PGDATABASE env vars
pg_dump -Fc | gzip > "${BACKUP_DIR}/${FILENAME}"

SIZE=$(du -h "${BACKUP_DIR}/${FILENAME}" | cut -f1)
echo "[backup] Created ${FILENAME} (${SIZE})"

# Prune old backups
DELETED=0
find "${BACKUP_DIR}" -name "tracker_*.sql.gz" -mtime "+${RETENTION_DAYS}" -print -delete | while read -r f; do
  echo "[backup] Pruned old backup: ${f}"
  DELETED=$((DELETED + 1))
done

echo "[backup] Backup complete. Retention: ${RETENTION_DAYS} days."
