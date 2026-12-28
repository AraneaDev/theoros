#!/usr/bin/env bash
set -euo pipefail

# manage.sh — Unified CLI for usage-tracker operations
# Replaces per-environment npm scripts with a single entry point.
#
# Usage:
#   ./scripts/manage.sh <command> [--env=dev|staging|prod] [-- extra args...]
#
# Examples:
#   ./scripts/manage.sh seed
#   ./scripts/manage.sh seed --env=staging
#   ./scripts/manage.sh admin:create --env=prod -- admin@co.com "Pass123!"
#   ./scripts/manage.sh logs --env=prod
#   ./scripts/manage.sh --help

ROOT_DIR="$(cd "$(dirname "$0")/.." && pwd)"

# ─── Colors ──────────────────────────────────────────────────────────
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[0;33m'
BOLD='\033[1m'
DIM='\033[2m'
RESET='\033[0m'

# ─── Defaults ────────────────────────────────────────────────────────
ENV="dev"
COMMAND=""
EXTRA_ARGS=()

# ─── Argument parsing ────────────────────────────────────────────────
parse_args() {
  local past_separator=false

  for arg in "$@"; do
    if $past_separator; then
      EXTRA_ARGS+=("$arg")
      continue
    fi

    case "$arg" in
      --env=*)
        ENV="${arg#--env=}"
        ;;
      --help|-h)
        COMMAND="help"
        return
        ;;
      --)
        past_separator=true
        ;;
      -*)
        echo -e "${RED}Unknown option: $arg${RESET}" >&2
        echo "Run './scripts/manage.sh --help' for usage." >&2
        exit 1
        ;;
      *)
        if [ -z "$COMMAND" ]; then
          COMMAND="$arg"
        else
          # Treat positional args after command as extra args
          EXTRA_ARGS+=("$arg")
        fi
        ;;
    esac
  done
}

# ─── Compose helper ──────────────────────────────────────────────────
# Returns the docker compose command prefix for the active environment.
compose_cmd() {
  case "$ENV" in
    dev)
      echo "docker compose"
      ;;
    staging)
      echo "docker compose -f deploy/staging/docker-compose.yml --env-file deploy/staging/.env"
      ;;
    prod)
      echo "docker compose -f deploy/prod/docker-compose.yml --env-file deploy/prod/.env"
      ;;
    *)
      echo -e "${RED}Unknown environment: $ENV${RESET}" >&2
      echo "Valid environments: dev, staging, prod" >&2
      exit 1
      ;;
  esac
}

# ─── Commands ─────────────────────────────────────────────────────────

# Run a maintenance script inside the app container (see docker/ut)
ut() {
  cd "$ROOT_DIR"
  $(compose_cmd) exec app ut "$@"
}

cmd_seed() {
  if [ "$ENV" != "dev" ]; then
    echo -e "${YELLOW}${BOLD}WARNING: This will seed demo data into the ${ENV} database.${RESET}"
    printf "Type 'yes' to confirm: "
    read -r confirm
    if [ "$confirm" != "yes" ]; then
      echo -e "${YELLOW}Aborted.${RESET}"
      exit 1
    fi
  fi
  echo -e "${GREEN}Seeding demo data (${BOLD}$ENV${RESET}${GREEN})...${RESET}"
  ut seed-demo
}

cmd_demo() {
  echo -e "${GREEN}Running demo event generator (${BOLD}$ENV${RESET}${GREEN})...${RESET}"
  ut demo-events "${EXTRA_ARGS[@]+"${EXTRA_ARGS[@]}"}"
}

cmd_logs() {
  local compose
  compose="$(compose_cmd)"
  cd "$ROOT_DIR"
  $compose logs -f "${EXTRA_ARGS[@]+"${EXTRA_ARGS[@]}"}"
}

cmd_stop() {
  local compose
  compose="$(compose_cmd)"
  echo -e "${YELLOW}Stopping services (${BOLD}$ENV${RESET}${YELLOW})...${RESET}"
  cd "$ROOT_DIR"
  $compose down "${EXTRA_ARGS[@]+"${EXTRA_ARGS[@]}"}"
}

cmd_ps() {
  local compose
  compose="$(compose_cmd)"
  cd "$ROOT_DIR"
  $compose ps "${EXTRA_ARGS[@]+"${EXTRA_ARGS[@]}"}"
}

# Two PostgreSQL servers on one data directory corrupt it, and lock files do not
# work across containers. Refuse to start next to an older multi-container stack.
refuse_legacy_stack() {
  local project="$ENV" running
  [ "$ENV" != "dev" ] || project="$(basename "$ROOT_DIR")"
  running="$(docker ps -q -f "label=com.docker.compose.project=$project" -f label=com.docker.compose.service=postgres)"
  if [ -n "$running" ]; then
    echo -e "${RED}The old multi-container stack is still running for ${BOLD}$ENV${RESET}${RED}.${RESET}" >&2
    echo "Move it over, data included, with: bash scripts/migrate-to-single-container.sh --env=$ENV" >&2
    exit 1
  fi
}

cmd_build() {
  refuse_legacy_stack
  local compose
  compose="$(compose_cmd)"
  echo -e "${GREEN}Building and starting services (${BOLD}$ENV${RESET}${GREEN})...${RESET}"
  cd "$ROOT_DIR"
  $compose up -d --build "${EXTRA_ARGS[@]+"${EXTRA_ARGS[@]}"}"
}

cmd_up() {
  refuse_legacy_stack
  local compose
  compose="$(compose_cmd)"
  echo -e "${GREEN}Starting services (${BOLD}$ENV${RESET}${GREEN})...${RESET}"
  cd "$ROOT_DIR"
  $compose up -d "${EXTRA_ARGS[@]+"${EXTRA_ARGS[@]}"}"
}

cmd_health() {
  # Health endpoint is always localhost:9000 regardless of env
  echo -e "${GREEN}Checking health (${BOLD}$ENV${RESET}${GREEN})...${RESET}"
  curl -s http://localhost:9000/health | jq .
}

cmd_admin_create() {
  echo -e "${GREEN}Creating admin user (${BOLD}$ENV${RESET}${GREEN})...${RESET}"
  ut create-admin "${EXTRA_ARGS[@]+"${EXTRA_ARGS[@]}"}"
}

cmd_reset_password() {
  echo -e "${GREEN}Resetting password (${BOLD}$ENV${RESET}${GREEN})...${RESET}"
  ut reset-password "${EXTRA_ARGS[@]+"${EXTRA_ARGS[@]}"}"
}

cmd_reset_2fa() {
  echo -e "${GREEN}Resetting 2FA (${BOLD}$ENV${RESET}${GREEN})...${RESET}"
  ut reset-2fa "${EXTRA_ARGS[@]+"${EXTRA_ARGS[@]}"}"
}

cmd_backup() {
  echo -e "${GREEN}Backing up database (${BOLD}$ENV${RESET}${GREEN})...${RESET}"
  ut backup
}

cmd_db_reset() {
  local compose
  compose="$(compose_cmd)"

  # Show what's about to be destroyed
  echo -e "${YELLOW}Current projects in ${BOLD}$ENV${RESET}${YELLOW} database:${RESET}"
  cd "$ROOT_DIR"
  $compose exec app ut psql -c "SELECT name, is_demo, created_at FROM projects ORDER BY created_at;" 2>/dev/null || true

  echo ""
  echo -e "${RED}${BOLD}WARNING: This will permanently delete ALL data in the ${ENV} database.${RESET}"
  echo -e "${RED}This action cannot be undone.${RESET}"
  printf "Type 'yes' to confirm: "
  read -r confirm
  if [ "$confirm" != "yes" ]; then
    echo -e "${YELLOW}Aborted.${RESET}"
    exit 1
  fi

  echo -e "${YELLOW}Truncating all tables (${BOLD}$ENV${RESET}${YELLOW})...${RESET}"
  $compose exec app ut psql -c "TRUNCATE funnel_results, funnels, goals, webhooks, event_definitions, daily_aggregates, annotations, project_members, settings, events, projects, users RESTART IDENTITY CASCADE;"
}

cmd_screenshots() {
  local only="${1:-}"
  local extra_flag=""
  if [ -n "$only" ]; then
    extra_flag="--only=$only"
  fi
  echo -e "${GREEN}Capturing screenshots (${BOLD}$ENV${RESET}${GREEN})${only:+ [${only} only]}...${RESET}"
  cd "$ROOT_DIR"
  case "$ENV" in
    dev)
      bash scripts/screenshots.sh $extra_flag "${EXTRA_ARGS[@]+"${EXTRA_ARGS[@]}"}"
      ;;
    *)
      COMPOSE_ARGS="-f deploy/$ENV/docker-compose.yml --env-file deploy/$ENV/.env" \
        bash scripts/screenshots.sh $extra_flag "${EXTRA_ARGS[@]+"${EXTRA_ARGS[@]}"}"
      ;;
  esac
}

cmd_install() {
  echo -e "${GREEN}Installing dependencies for all packages...${RESET}"
  cd "$ROOT_DIR/server"     && npm install
  cd "$ROOT_DIR/dashboard"  && npm install
  cd "$ROOT_DIR/sdk/browser" && npm install
  cd "$ROOT_DIR/sdk/node"   && npm install
  cd "$ROOT_DIR/docs"       && npm install
}

cmd_setup_hooks() {
  echo -e "${GREEN}Configuring git hooks path...${RESET}"
  cd "$ROOT_DIR"
  git config core.hooksPath scripts/hooks
  echo -e "${GREEN}Done. Commits now run lint --fix and a typecheck.${RESET}"
}

# ─── Help ─────────────────────────────────────────────────────────────

cmd_help() {
  cat <<HELP
${BOLD}Usage:${RESET}
  ./scripts/manage.sh <command> [--env=dev|staging|prod] [-- extra args...]

${BOLD}Commands:${RESET}
  ${GREEN}seed${RESET}              Seed the database with demo data
  ${GREEN}demo${RESET}              Run continuous demo event generator
  ${GREEN}logs${RESET}              Follow logs from all services
  ${GREEN}stop${RESET}              Stop all services
  ${GREEN}ps${RESET}                Show container status
  ${GREEN}build${RESET}             Build and start services (detached)
  ${GREEN}up${RESET}                Start services without rebuilding (detached)
  ${GREEN}health${RESET}            Check API health endpoint
  ${GREEN}admin:create${RESET}      Create an admin user
  ${GREEN}reset-password${RESET}    Reset a user's password
  ${GREEN}reset-2fa${RESET}         Reset a user's two-factor authentication
  ${GREEN}backup${RESET}            Write a database backup to backups/ now
  ${GREEN}db:reset${RESET}          Truncate all database tables
  ${GREEN}screenshots${RESET}       Capture all dashboard screenshots (demo + admin)
  ${GREEN}screenshots:demo${RESET}  Capture demo screenshots only (no 2FA needed)
  ${GREEN}screenshots:admin${RESET} Capture admin screenshots only (with 2FA)
  ${GREEN}install${RESET}           Install dependencies for all packages
  ${GREEN}setup-hooks${RESET}       Lint and typecheck on commit

${BOLD}Options:${RESET}
  --env=ENV         Target environment: dev (default), staging, prod
  --help, -h        Show this help message

${BOLD}Examples:${RESET}
  ${DIM}# Seed demo data in dev environment${RESET}
  ./scripts/manage.sh seed

  ${DIM}# Seed demo data in staging${RESET}
  ./scripts/manage.sh seed --env=staging

  ${DIM}# Create admin in production${RESET}
  ./scripts/manage.sh admin:create --env=prod -- admin@co.com "Pass!"

  ${DIM}# Follow production logs${RESET}
  ./scripts/manage.sh logs --env=prod

  ${DIM}# Send one batch of demo events${RESET}
  ./scripts/manage.sh demo -- --once

  ${DIM}# Show staging container status${RESET}
  ./scripts/manage.sh ps --env=staging

  ${DIM}# Reset password in staging${RESET}
  ./scripts/manage.sh reset-password --env=staging -- user@co.com "NewPass!"
HELP
}

# ─── Dispatch ─────────────────────────────────────────────────────────

parse_args "$@"

if [ -z "$COMMAND" ]; then
  echo -e "${RED}No command specified.${RESET}" >&2
  echo "" >&2
  cmd_help >&2
  exit 1
fi

case "$COMMAND" in
  seed)            cmd_seed ;;
  demo)            cmd_demo ;;
  logs)            cmd_logs ;;
  stop)            cmd_stop ;;
  ps)              cmd_ps ;;
  build)           cmd_build ;;
  up)              cmd_up ;;
  health)          cmd_health ;;
  admin:create)    cmd_admin_create ;;
  reset-password)  cmd_reset_password ;;
  reset-2fa)       cmd_reset_2fa ;;
  backup)          cmd_backup ;;
  db:reset)        cmd_db_reset ;;
  screenshots)       cmd_screenshots ;;
  screenshots:admin) cmd_screenshots admin ;;
  screenshots:demo)  cmd_screenshots demo ;;
  install)           cmd_install ;;
  setup-hooks)     cmd_setup_hooks ;;
  help)            cmd_help ;;
  *)
    echo -e "${RED}Unknown command: $COMMAND${RESET}" >&2
    echo "Run './scripts/manage.sh --help' for available commands." >&2
    exit 1
    ;;
esac
