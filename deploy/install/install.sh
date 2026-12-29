#!/bin/sh
# Install or update Theoros with Docker.
#
#   curl -fsSL https://github.com/AraneaDev/theoros/releases/latest/download/install.sh | sh
#
# Options go after "sh -s --":
#   --dir <folder>     where to install (default: theoros, in the folder you are in)
#   --url <address>    the public address, such as https://stats.example.com
#                      (default: http://localhost:9000, only for this machine)
#   --email <address>  login of the first account (default: admin@example.com)
#   --port <number>    port on this machine (default: 9000)
#   --dry-run          say what would happen, change nothing
#
# Everything is in one folder: compose.yaml, .env with the secrets, data/ and
# backups/. Running it again in the same place, or in that folder itself,
# updates Theoros and keeps all of it.
set -eu

version=__VERSION__ # filled in when a release is made
releases=${THEOROS_RELEASES:-https://github.com/AraneaDev/theoros/releases/download/v$version}

dir='' url='' email=admin@example.com port=9000 dry_run=false
say() { printf '%s\n' "$*"; }
die() { printf 'theoros: %s\n' "$*" >&2; exit 1; }

while [ $# -gt 0 ]; do
  case "$1" in
    --dir|--url|--email|--port)
      [ $# -ge 2 ] || die "$1 needs a value"
      case "$1" in --dir) dir=$2 ;; --url) url=${2%/} ;; --email) email=$2 ;; --port) port=$2 ;; esac
      shift 2 ;;
    --dry-run) dry_run=true; shift ;;
    *) die "unknown option $1. Options: --dir, --url, --email, --port, --dry-run" ;;
  esac
done
case "$port" in ''|*[!0-9]*) die "--port has to be a number" ;; esac
case "$url" in ''|http://*|https://*) ;; *) die "--url has to start with https:// or http://" ;; esac
case "$url$email" in *[!A-Za-z0-9@._+:/-]*) die "--url or --email has a character that does not belong there" ;; esac

command -v docker >/dev/null 2>&1 || die "Docker is needed. Install it from https://docs.docker.com/engine/install/ and run this again"
command -v curl >/dev/null 2>&1 || die "curl is needed"
docker info >/dev/null 2>&1 || die "Docker does not answer. Is it running, and may this user use it?"
docker compose version >/dev/null 2>&1 || die "Docker Compose v2 is needed: https://docs.docker.com/compose/install/"

if [ -z "$dir" ]; then
  # Inside an installation the update is for that one
  if grep -q '^THEOROS_VERSION=' .env 2>/dev/null; then dir=$PWD; else dir=theoros; fi
fi
case "$dir" in /*) ;; *) dir=$PWD/$dir ;; esac
if [ -d "$dir" ]; then dir=$(cd "$dir" && pwd -P); fi
is_update=false
if [ -f "$dir/.env" ]; then
  grep -q '^THEOROS_VERSION=' "$dir/.env" || die "$dir has a .env of something else. Choose another folder with --dir"
  is_update=true
fi

# A second folder would take over the container of the first, with an empty database
other=$(docker ps -a --filter label=com.docker.compose.project=theoros --format '{{.Label "com.docker.compose.project.working_dir"}}' | head -1)
if [ -n "$other" ] && [ "$other" != "$dir" ]; then
  die "Theoros is already installed in $other. To update it, add: --dir $other"
fi

# Docker opens a port without an address to the whole network. Only a plain http
# address of another name needs that: a proxy with HTTPS runs on this machine.
url=${url:-http://localhost:$port}
case "$url" in
  https://*|http://localhost|http://localhost[:/]*|http://127.0.0.1|http://127.0.0.1[:/]*) listen=127.0.0.1:$port ;;
  *) listen=$port ;;
esac

if $dry_run; then
  if $is_update; then say "Would update the Theoros in $dir to $version and restart it."
  else say "Would install Theoros $version in $dir, listening on $listen."; fi
  exit 0
fi

mkdir -p "$dir"
cd "$dir"
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
curl -fsSL "$releases/compose.yaml" -o "$work/compose.yaml" || die "could not download compose.yaml of version $version"

# The value of a setting in .env
setting() { sed -n "s/^$1=//p" .env | tail -1; }

if $is_update; then
  # A file that was changed by hand stays
  if [ -f compose.yaml ] && ! cmp -s compose.yaml "$work/compose.yaml"; then
    cp "$work/compose.yaml" compose.new.yaml
    say "Your compose.yaml differs from the one of $version. Yours is kept; the new one is compose.new.yaml."
  else
    cp "$work/compose.yaml" compose.yaml
  fi
  sed "s/^THEOROS_VERSION=.*/THEOROS_VERSION=$version/" .env > "$work/env"
  cat "$work/env" > .env # keeps the owner and rights of the file
else
  random() { od -An -N"$1" -tx1 /dev/urandom | tr -d ' \n'; }
  cp "$work/compose.yaml" compose.yaml
  (
    umask 077
    cat > .env <<ENV
THEOROS_VERSION=$version
THEOROS_LISTEN=$listen
CORS_ORIGINS=$url
ADMIN_EMAIL=$email
ADMIN_PASSWORD=Aa1-$(random 12)
POSTGRES_PASSWORD=$(random 24)
JWT_SECRET=$(random 48)
TOTP_ENCRYPTION_KEY=$(random 32)
ENV
  )
fi

# Compose lets these win over .env and compose.yaml
unset THEOROS_VERSION THEOROS_LISTEN COMPOSE_FILE COMPOSE_PROJECT_NAME COMPOSE_ENV_FILES
docker compose pull --quiet
docker compose up -d --wait --wait-timeout 600 || die "it did not start. See: cd $dir && docker compose logs"

say ""
if $is_update; then
  say "Theoros is now version $version: $(setting CORS_ORIGINS)"
  # Installed before the port was limited to this machine
  case "$(setting THEOROS_LISTEN) $(setting CORS_ORIGINS)" in
    *:*' '*) ;;
    *' http://localhost'*) say "Its port is open to your network. To limit it to this machine, set THEOROS_LISTEN=127.0.0.1:$(setting THEOROS_LISTEN) in $dir/.env and run: docker compose up -d" ;;
  esac
else
  say "Theoros $version is running."
  say ""
  say "  Open      $(setting CORS_ORIGINS)"
  say "  Log in    $(setting ADMIN_EMAIL)"
  say "  Password  $(setting ADMIN_PASSWORD)"
  say ""
  say "Everything is in $dir. Keep its .env safe: it holds the keys to your data."
  case "$url" in https://*) say "Next, point your web server at port $port: https://theoros.aranea.dev/operate/server#https" ;; esac
  case "$listen" in
    127.0.0.1:*) ;;
    *) say "Port $port is open to your network, without HTTPS. See: https://theoros.aranea.dev/operate/server#who-can-reach-the-port" ;;
  esac
fi
