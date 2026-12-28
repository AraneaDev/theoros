#!/usr/bin/env bash
# Build zip archives for server-side SDKs (Node, PHP, Python).
# Output: docs/public/downloads/theoros-{node,php,python}.zip
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
OUT_DIR="$ROOT_DIR/docs/public/downloads"

rm -rf "$OUT_DIR"
mkdir -p "$OUT_DIR"

echo "==> Building SDK zips into $OUT_DIR"

# Node SDK
(
  cd "$ROOT_DIR/sdk/node"
  zip -r "$OUT_DIR/theoros-node.zip" \
    src/ package.json tsconfig.json README.md \
    -x "node_modules/*" "dist/*" "tests/*"
)
echo "    theoros-node.zip"

# PHP SDK
(
  cd "$ROOT_DIR/sdk/php"
  zip -r "$OUT_DIR/theoros-php.zip" \
    src/ composer.json README.md \
    -x "tests/*"
)
echo "    theoros-php.zip"

# Python SDK
(
  cd "$ROOT_DIR/sdk/python"
  zip -r "$OUT_DIR/theoros-python.zip" \
    theoros/ usage_tracker/ pyproject.toml README.md \
    -x "tests/*" "*__pycache__*"
)
echo "    theoros-python.zip"

# .NET SDK
(
  cd "$ROOT_DIR/sdk/dotnet"
  zip -r "$OUT_DIR/theoros-dotnet.zip" \
    src/ TheorosSdk.csproj README.md \
    -x "bin/*" "obj/*" "tests/*"
)
echo "    theoros-dotnet.zip"

echo "==> Done. SDK zips:"
ls -lh "$OUT_DIR"/*.zip
