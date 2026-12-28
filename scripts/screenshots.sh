#!/usr/bin/env bash
set -euo pipefail

# Screenshots wrapper: backs up admin 2FA, runs e2e, restores 2FA
# Usage:
#   bash scripts/screenshots.sh              # Run all (demo + admin)
#   bash scripts/screenshots.sh --only=demo  # Demo screenshots only
#   bash scripts/screenshots.sh --only=admin # Admin screenshots only

ROOT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
COMPOSE_ARGS="${COMPOSE_ARGS:-}"
COMPOSE="docker compose $COMPOSE_ARGS"

ONLY="all"
PW_ARGS=()

for arg in "$@"; do
  case "$arg" in
    --only=*) ONLY="${arg#--only=}" ;;
    *) PW_ARGS+=("$arg") ;;
  esac
done

cd "$ROOT_DIR"

# Use a persistent backup table inside Postgres to avoid shell escaping issues
# with bcrypt hashes ($2b$12$...) in backup_codes
psql_exec() {
  $COMPOSE exec -T app ut psql -tA <<< "$1"
}

# 2FA backup/restore is only needed when running admin tests
needs_admin() {
  [[ "$ONLY" == "all" || "$ONLY" == "admin" ]]
}

if needs_admin; then
  echo "==> Backing up admin 2FA state..."
  psql_exec "
    DROP TABLE IF EXISTS _2fa_backup;
    CREATE TABLE _2fa_backup AS
      SELECT totp_secret, totp_enabled, backup_codes
      FROM users WHERE email = 'admin@example.com';
  "

  restore_2fa() {
    cd "$ROOT_DIR"
    echo "==> Restoring admin 2FA state..."
    psql_exec "
      UPDATE users SET
        totp_secret = b.totp_secret,
        totp_enabled = b.totp_enabled,
        backup_codes = b.backup_codes
      FROM _2fa_backup b
      WHERE users.email = 'admin@example.com';
      DROP TABLE IF EXISTS _2fa_backup;
    "
    echo "==> Admin 2FA restored."
  }

  # Restore on exit (success or failure)
  trap restore_2fa EXIT

  echo "==> Resetting admin 2FA for screenshot capture..."
  psql_exec "
    UPDATE users SET
      totp_secret = NULL, totp_enabled = FALSE,
      backup_codes = NULL, token_valid_after = NOW()
    WHERE email = 'admin@example.com';
  "
fi

if [[ "$ONLY" == "all" || "$ONLY" == "demo" ]]; then
  echo "==> Running demo screenshot tests..."
  cd "$ROOT_DIR/e2e" && npx playwright test tests/screenshots.spec.ts "${PW_ARGS[@]+"${PW_ARGS[@]}"}"
fi

if needs_admin; then
  echo "==> Running admin screenshot tests..."
  cd "$ROOT_DIR/e2e" && npx playwright test tests/screenshots-admin.spec.ts "${PW_ARGS[@]+"${PW_ARGS[@]}"}"
fi

echo "==> Screenshots saved to docs/public/screenshots/"
echo "    Run 'npm run docs:build' to update the VitePress build."
