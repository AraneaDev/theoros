#!/usr/bin/env bash
# Generate thumbnail versions of all doc screenshots.
# Usage: ./scripts/generate-thumbs.sh
#
# Produces WebP thumbnails at 480px wide in docs/public/screenshots/thumbs/
# Only regenerates if the source is newer than the existing thumb.

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
REPO_ROOT="$(dirname "$SCRIPT_DIR")"

SRC_DIR="$REPO_ROOT/docs/public/screenshots"
OUT_DIR="$SRC_DIR/thumbs"
WIDTH=960
QUALITY=75

if ! command -v convert &>/dev/null; then
  echo "Error: ImageMagick (convert) is required. Install with: sudo apt install imagemagick" >&2
  exit 1
fi

mkdir -p "$OUT_DIR"

count=0
skipped=0

for src in "$SRC_DIR"/*.png; do
  [ -f "$src" ] || continue
  name="$(basename "$src" .png)"
  out="$OUT_DIR/${name}.webp"

  # Skip if thumb is newer than source
  if [ -f "$out" ] && [ "$out" -nt "$src" ]; then
    skipped=$((skipped + 1))
    continue
  fi

  convert "$src" -resize "${WIDTH}x>" -quality "$QUALITY" -strip "$out"
  count=$((count + 1))
done

echo "Thumbnails: ${count} generated, ${skipped} skipped (up to date)"
echo "Output: $OUT_DIR/ ($(du -sh "$OUT_DIR" | cut -f1))"
