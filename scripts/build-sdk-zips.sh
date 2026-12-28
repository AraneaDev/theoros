#!/usr/bin/env bash
# Build zip archives for server-side SDKs (Node, PHP, Python).
# Output: docs/public/downloads/usage-tracker-{node,php,python}.zip
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
OUT_DIR="$ROOT_DIR/docs/public/downloads"

rm -rf "$OUT_DIR"
mkdir -p "$OUT_DIR"

echo "==> Building SDK zips into $OUT_DIR"

# Node SDK
(
  cd "$ROOT_DIR/sdk/node"
  zip -r "$OUT_DIR/usage-tracker-node.zip" \
    src/ package.json tsconfig.json README.md \
    -x "node_modules/*" "dist/*" "tests/*"
)
echo "    usage-tracker-node.zip"

# PHP SDK
(
  cd "$ROOT_DIR/sdk/php"
  zip -r "$OUT_DIR/usage-tracker-php.zip" \
    src/ composer.json README.md \
    -x "tests/*"
)
echo "    usage-tracker-php.zip"

# Python SDK
(
  cd "$ROOT_DIR/sdk/python"
  zip -r "$OUT_DIR/usage-tracker-python.zip" \
    usage_tracker/ pyproject.toml README.md \
    -x "tests/*" "*__pycache__*"
)
echo "    usage-tracker-python.zip"

# .NET SDK
(
  cd "$ROOT_DIR/sdk/dotnet"
  zip -r "$OUT_DIR/usage-tracker-dotnet.zip" \
    src/ UsageTrackerSdk.csproj README.md \
    -x "bin/*" "obj/*" "tests/*"
)
echo "    usage-tracker-dotnet.zip"

echo "==> Done. SDK zips:"
ls -lh "$OUT_DIR"/*.zip
