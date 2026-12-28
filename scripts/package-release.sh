#!/usr/bin/env bash
# Collect everything a release offers in one folder: the installers, the
# browser script and a package for each SDK, with their checksums.
#
# Usage: scripts/package-release.sh <version> <folder> [download address]
set -euo pipefail

version=${1:?Usage: package-release.sh <version> <folder> [download address]}
mkdir -p "${2:?Name the folder to write to}"
out=$(cd "$2" && pwd)
releases=${3:-https://github.com/AraneaDev/theoros/releases/download/v$version}
root=$(cd "$(dirname "$0")/.." && pwd)
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT

for script in install.sh install-sdk.sh; do
  sed "s/^version=__VERSION__.*/version=$version/" "$root/deploy/install/$script" > "$out/$script"
done
cp "$root/deploy/install/compose.yaml" "$out/"

# Node.js and browser: what npm would publish
for name in node browser; do
  (cd "$root/sdk/$name" && npm run build --silent >&2 && npm pack --silent --pack-destination "$work" >/dev/null)
  mv "$work"/araneadev-theoros*.tgz "$out/theoros-$name.tgz"
done
cp "$root/sdk/browser/dist/t.js" "$out/"

# git archive takes only what is committed, without local build output
git -C "$root" archive --format=zip -o "$out/theoros-python.zip" HEAD:sdk/python
git -C "$root" archive --format=zip -o "$out/theoros-php.zip" HEAD:sdk/php

# Composer can install from a zip when it gets the description of the package too
SHA1=$(sha1sum "$out/theoros-php.zip" | cut -d' ' -f1) VERSION=$version URL="$releases/theoros-php.zip" \
  node -e '
    const { name, require, autoload, license, description } = JSON.parse(fs.readFileSync(process.argv[1]));
    const { VERSION: version, URL: url, SHA1: shasum } = process.env;
    console.log(JSON.stringify({ type: "package", package: { name, version, description, license, require, autoload, dist: { type: "zip", url, shasum } } }));
  ' "$root/sdk/php/composer.json" > "$out/theoros-php.json"

if command -v dotnet >/dev/null; then
  dotnet pack "$root/sdk/dotnet" -c Release -o "$out" -p:Version="$version" -nologo -v quiet >&2
else
  docker run --rm -v "$root/sdk/dotnet:/src:ro" -v "$out:/out" mcr.microsoft.com/dotnet/sdk:10.0-alpine \
    sh -c "cp -r /src /w && cd /w && rm -rf bin obj && dotnet pack -c Release -o /tmp/out -p:Version=$version -nologo -v quiet && cp /tmp/out/*.nupkg /out/ && chown $(id -u):$(id -g) /out/*.nupkg" >&2
fi

(cd "$out" && rm -f SHA256SUMS && sha256sum -- * > "$work/SHA256SUMS" && mv "$work/SHA256SUMS" .)
ls -lh "$out"
