#!/usr/bin/env bash
# Package a release, serve it on this machine and use both installers the way a
# person would: a new server, an update, and an SDK in an empty project of
# every language.
#
# Usage: scripts/test-installers.sh <image>
set -euo pipefail

image=${1:?Usage: test-installers.sh <image>}
root=$(cd "$(dirname "$0")/.." && pwd)
version=0.0.1
work=$(mktemp -d)
export THEOROS_RELEASES=http://127.0.0.1:8977

finish() {
  status=$?
  if [ -d "$work/server" ]; then (cd "$work/server" && docker compose down >/dev/null 2>&1) || true; fi
  if [ -n "${web:-}" ]; then kill "$web" 2>/dev/null || true; fi
  # The database files belong to other users
  docker run --rm -v "$work:/work" --entrypoint rm "$image" -rf /work/server || true
  docker image rm "ghcr.io/araneadev/theoros:$version" >/dev/null 2>&1 || true
  rm -rf "$work"
  exit "$status"
}
trap finish EXIT

"$root/scripts/package-release.sh" "$version" "$work/release" "$THEOROS_RELEASES" >/dev/null
docker tag "$image" "ghcr.io/araneadev/theoros:$version"
sed -i 's/^    restart: unless-stopped/    pull_policy: never\n&/' "$work/release/compose.yaml"
python3 -I -m http.server 8977 --bind 127.0.0.1 --directory "$work/release" >/dev/null 2>&1 & web=$!
until curl -fso /dev/null "$THEOROS_RELEASES/install.sh"; do sleep 0.2; done

install_server() { curl -fsSL "$THEOROS_RELEASES/install.sh" | sh -s -- --port 9077 "$@" >> "$work/server.log" 2>&1 || { cat "$work/server.log" >&2; return 1; }; }
log_in() {
  password=$(sed -n 's/^ADMIN_PASSWORD=//p' "$work/server/.env")
  curl -fsS -o /dev/null -H 'content-type: application/json' -H 'origin: http://localhost:9077' \
    -d "{\"email\":\"me@example.com\",\"password\":\"$password\"}" http://localhost:9077/api/v1/auth/login
}
test_server() {
  # Whatever is in the shell of the person who installs must not end up in the server
  export ADMIN_PASSWORD=from-the-shell POSTGRES_PASSWORD=from-the-shell THEOROS_LISTEN=1 COMPOSE_PROJECT_NAME=other
  mkdir "$work/place" && cd "$work/place"
  install_server --email me@example.com --dir ../server
  log_in
  # Without --url only this machine may reach the port
  grep -qx 'THEOROS_LISTEN=127.0.0.1:9077' "$work/server/.env"
  test "$(docker port "$(docker ps -q --filter label=com.docker.compose.project=theoros)" 3000)" = 127.0.0.1:9077
  test "$(stat -c %a "$work/server/.env")" = 600
  cp "$work/server/.env" "$work/env"
  echo '# changed by hand' >> "$work/server/compose.yaml"
  # From another folder it has to refuse, and not start an empty server
  if curl -fsSL "$THEOROS_RELEASES/install.sh" | sh > "$work/refused" 2>&1; then return 1; fi
  grep -q "already installed in $work/server" "$work/refused"
  test ! -e "$work/place/theoros"
  # Inside the folder it updates
  cd "$work/server"
  install_server
  log_in
  cmp "$work/server/.env" "$work/env"
  grep -q '^# changed by hand' "$work/server/compose.yaml"
  test -f "$work/server/compose.new.yaml"
}

# An empty project in a container: prepare it, run the installer, use the SDK
test_sdk() {
  docker run --rm --network host -e THEOROS_RELEASES "$1" sh -euc \
    "mkdir /p; cd /p; $2; curl -fsSL $THEOROS_RELEASES/install-sdk.sh | sh; $3"
}
test_node() {
  test_sdk node:26-alpine "apk add -q curl; echo '{\"type\":\"module\"}' > package.json" \
    "echo \"import { Theoros } from '@araneadev/theoros-node'; import '@araneadev/theoros-node/middleware/express'; new Theoros({ apiKey: 'k', endpoint: 'https://x.example' }).close()\" > t.js; node t.js"
}
test_php() {
  test_sdk composer:2 "echo '{}' > composer.json; composer config secure-http false" \
    "php -r 'require \"vendor/autoload.php\"; Theoros\\Theoros::init([\"apiKey\" => \"k\", \"endpoint\" => \"https://x.example\"]);'"
}
test_python() {
  test_sdk python:3.14-alpine "apk add -q curl; touch requirements.txt" \
    "grep -q '^theoros @ ' requirements.txt; python -c 'import theoros.middleware.wsgi, theoros.middleware.asgi; from theoros import Theoros'"
}
test_dotnet() {
  test_sdk mcr.microsoft.com/dotnet/sdk:10.0-alpine "apk add -q curl; dotnet new web -n app >/dev/null; cd app" \
    "sed -i 's/^var app = .*/&\napp.UseTheoros(new TheorosSdk.Theoros(new TheorosSdk.TheorosConfig { ApiKey = \"k\", Endpoint = \"https:\/\/x.example\" }));/; 1i using TheorosSdk.Middleware;' Program.cs; dotnet build -v quiet -nologo"
}

declare -A jobs
for part in server node php python dotnet; do
  "test_$part" > "$work/$part.log" 2>&1 & jobs[$part]=$!
done
failed=0
for part in "${!jobs[@]}"; do
  if wait "${jobs[$part]}"; then echo "OK      $part"
  else echo "FAILED  $part"; cat "$work/$part.log"; failed=1; fi
done
exit "$failed"
