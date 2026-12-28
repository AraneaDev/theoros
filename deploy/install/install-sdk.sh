#!/bin/sh
# Add the Theoros SDK to the project in this folder.
#
#   curl -fsSL https://github.com/AraneaDev/theoros/releases/latest/download/install-sdk.sh | sh
#
# It looks at the files in the folder to choose the language. To choose it
# yourself: ... | sh -s -- node, php, python, dotnet or browser
set -eu

version=__VERSION__ # filled in when a release is made
releases=${THEOROS_RELEASES:-https://github.com/AraneaDev/theoros/releases/download/v$version}

say() { printf '%s\n' "$*"; }
die() { printf 'theoros: %s\n' "$*" >&2; exit 1; }
need() { command -v "$1" >/dev/null 2>&1 || die "$1 is needed for this"; }
project() { find . -maxdepth 1 -name '*.csproj' | head -2; }

language=${1:-}
if [ -z "$language" ]; then
  found=''
  if [ -f package.json ]; then found="$found node"; fi
  if [ -f composer.json ]; then found="$found php"; fi
  if [ -f pyproject.toml ] || [ -f requirements.txt ]; then found="$found python"; fi
  if [ -n "$(project)" ]; then found="$found dotnet"; fi
  # shellcheck disable=SC2086 # the words are the point
  set -- $found
  case $# in
    0) die "no package.json, composer.json, pyproject.toml, requirements.txt or .csproj here. Name the language: ... | sh -s -- php" ;;
    1) language=$1 ;;
    *) die "this folder has files for $*. Name one: ... | sh -s -- $1" ;;
  esac
fi

# Downloads a file of the release and compares it with the published checksum
fetch() {
  need curl
  curl -fsSL "$releases/$1" -o "$2/$1" || die "could not download $1"
  curl -fsSL "$releases/SHA256SUMS" -o "$2/SHA256SUMS" || die "could not download SHA256SUMS"
  wanted=$(awk -v name="$1" '$2 == name { print $1 }' "$2/SHA256SUMS")
  if command -v sha256sum >/dev/null 2>&1; then got=$(sha256sum "$2/$1"); else got=$(shasum -a 256 "$2/$1"); fi
  [ -n "$wanted" ] && [ "${got%% *}" = "$wanted" ] || die "the checksum of $1 is wrong, nothing was installed"
  rm "$2/SHA256SUMS"
}

case "$language" in
  node|browser)
    file=theoros-$language.tgz
    # The lockfile that is there tells which package manager the project uses
    if [ -f pnpm-lock.yaml ]; then need pnpm; pnpm add "$releases/$file"
    elif [ -f yarn.lock ]; then need yarn; yarn add "$releases/$file"
    elif [ -f bun.lock ] || [ -f bun.lockb ]; then need bun; bun add "$releases/$file"
    else need npm; npm install "$releases/$file"; fi ;;
  php)
    need composer
    work=$(mktemp -d); trap 'rm -rf "$work"' EXIT
    fetch theoros-php.json "$work"
    composer config repositories.theoros "$(cat "$work/theoros-php.json")"
    composer require "araneadev/theoros:$version" ;;
  python)
    package="theoros @ $releases/theoros-python.zip"
    if [ -f uv.lock ]; then need uv; uv add "$package"
    elif [ -f poetry.lock ]; then need poetry; poetry add "$releases/theoros-python.zip"
    else
      need python3
      python3 -m pip install "$package"
      if [ -f requirements.txt ]; then
        { grep -v '^theoros @ ' requirements.txt || true; printf '%s\n' "$package"; } > requirements.txt.theoros
        cat requirements.txt.theoros > requirements.txt
        rm requirements.txt.theoros
      fi
    fi ;;
  dotnet)
    need dotnet
    [ "$(project | wc -l)" -eq 1 ] || die "run this in a folder with one .csproj"
    mkdir -p packages
    fetch "TheorosSdk.$version.nupkg" packages
    config=nuget.config
    if [ -f NuGet.Config ]; then config=NuGet.Config; elif [ ! -f nuget.config ]; then dotnet new nugetconfig >/dev/null; fi
    grep -q 'key="theoros"' "$config" || dotnet nuget add source ./packages --name theoros --configfile "$config" >/dev/null
    dotnet add package TheorosSdk --version "$version"
    say "The package is in packages/. Commit that folder and nuget.config, so others can build too." ;;
  *) die "there is no SDK for $language. Choose node, php, python, dotnet or browser" ;;
esac

say ""
say "Theoros $version is added. First steps: https://theoros.aranea.dev/sdk/$language"
