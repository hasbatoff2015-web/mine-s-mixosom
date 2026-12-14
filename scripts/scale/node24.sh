#!/usr/bin/env bash
# Optional user-local runtime for a test account. Prints only the binary path
# to stdout so the same command can be used via ssh ... 'bash -s'.
set -euo pipefail
umask 077
if [[ $(uname -s) != Linux || $EUID -eq 0 ]]; then
  echo 'Run as a non-root Linux/WSL test user.' >&2
  exit 1
fi
if command -v node >/dev/null && [[ $(node -v) == v24.* ]]; then
  node -p 'process.execPath'
  exit
fi
base="$HOME/.local/megacraft-lab"
dest="$base/node24"
if [[ ! -x "$dest/bin/node" ]]; then
  case $(uname -m) in
    x86_64) arch=x64 ;;
    aarch64) arch=arm64 ;;
    *) echo 'Install Node 24 for this architecture manually.' >&2; exit 1 ;;
  esac
  mkdir -p "$base"
  tmp=$(mktemp -d "$base/.download-XXXXXXXX")
  trap 'rm -rf -- "$tmp"' EXIT
  cd "$tmp"
  url=https://nodejs.org/dist/latest-v24.x
  curl -fsS --retry 2 "$url/SHASUMS256.txt" -o sums
  file=$(awk -v suffix="-linux-$arch.tar.xz" '$2 ~ /^node-v24\.[0-9]+\.[0-9]+-linux-(x64|arm64)\.tar\.xz$/ && index($2,suffix) {print $2}' sums)
  [[ -n "$file" && "$file" != *$'\n'* ]]
  curl -fsS --retry 2 "$url/$file" -o "$file"
  awk -v file="$file" '$2==file' sums | sha256sum --check --quiet
  mkdir runtime
  tar -xJf "$file" --strip-components=1 -C runtime
  [[ $(runtime/bin/node -v) == v24.* ]]
  mv -Tn runtime "$dest"
fi
[[ $("$dest/bin/node" -v) == v24.* ]]
printf '%s\n' "$dest/bin/node"
