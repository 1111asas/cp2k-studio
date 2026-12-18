#!/usr/bin/env bash
# Run in WSL Ubuntu 24.04 x86-64 to prepare a fresh, isolated runtime cache.
# This script uses prebuilt CP2K files. It never compiles or launches CP2K.
set -euo pipefail
cd "$(dirname "$0")/.."
mkdir -p .build
studio="$PWD"
app_cache="$studio/.build"
electron_version='45.7.0'
if [[ ! -x agent-sdk/node_modules/.bin/esbuild || ! -f agent-sdk/node_modules/ssh2/lib/client.js ||
      ! -f agent-sdk/node_modules/@earendil-works/pi-coding-agent/dist/core/tools/index.js ||
      ! -f agent-sdk/node_modules/minimatch/package.json ||
      ! -f .build/agent-install.sha256 ]] || ! sha256sum --check --status .build/agent-install.sha256; then
  npm ci --prefix agent-sdk --no-fund --no-audit
  sha256sum agent-sdk/package.json agent-sdk/package-lock.json > .build/agent-install.sha256
fi
if [[ ! -f .build/node_modules/@electron/asar/package.json || ! -f .build/node_modules/rcedit/bin/rcedit-x64.exe ]]; then
  npm install --prefix .build --ignore-scripts --no-fund --no-audit @electron/asar@3.4.1 rcedit@4.0.1
fi
if [[ ! -s .build/term/node_modules/node-pty/prebuilds/win32-x64/conpty.node ]]; then
  npm install --prefix .build/term --ignore-scripts --no-fund --no-audit --save-exact node-pty@1.1.0
fi
if [[ ! -x .build/nsis/usr/bin/makensis ]]; then
  (
    cd .build
    mkdir -p nsis nsis-debs
    cd nsis-debs
    apt-get download nsis nsis-common
    for f in *.deb; do dpkg-deb -x "$f" ../nsis; done
  )
fi
if [[ ! -s .build/win/electron.exe ]]; then
  if [[ ! -s .build/electron.zip ]]; then
    curl -fL --retry 2 "https://github.com/electron/electron/releases/download/v$electron_version/electron-v$electron_version-win32-x64.zip" -o .build/electron.zip
  fi
  python3 - "$electron_version" <<'PY'
import sys, zipfile
with zipfile.ZipFile('.build/electron.zip') as z:
    if z.read('version').decode().strip() != sys.argv[1]:
        raise SystemExit('Wrong Electron distribution')
    z.extractall('.build/win')
PY
fi
engine="$app_cache/win/resources/engine"
upstream="$app_cache/upstream"
mkdir -p "$upstream"
base_url='https://github.com/cp2k/cp2k/releases/download/v2026.2'
fetch_verified() {
  local name="$1" file="$2" sha="$3"
  if [[ ! -s "$file" ]]; then
    curl -fL --retry 3 "$base_url/$name" -o "$file.part"
    echo "$sha  $file.part" | sha256sum -c -
    mv "$file.part" "$file"
  else
    echo "$sha  $file" | sha256sum -c -
  fi
}
fetch_verified cp2k-2026.2-Linux-gnu-x86_64.ssmp "$upstream/cp2k.ssmp" 1497870e84fc4092890d1345a7ea8f61922cc162ced32cab86e359a7b9142b6f
fetch_verified cp2k-2026.2.tar.bz2 "$upstream/source.tar.bz2" f9bd86f580f57a53a0768c0045d1417f9f9a1d66d851ed7f662f496200043373
# Use a fresh directory so old executables and data files cannot enter the package.
engine_stage=$(mktemp -d "$upstream/engine.XXXXXXXX")
tar -xjf "$upstream/source.tar.bz2" -C "$engine_stage" cp2k-2026.2/{data,LICENSE}
mkdir -p "$engine_stage/runtime/bin"
install -m 755 "$upstream/cp2k.ssmp" "$engine_stage/runtime/bin/cp2k.ssmp"
cp -rL "$engine_stage/cp2k-2026.2/data" "$engine_stage/runtime/data"
cp "$engine_stage/cp2k-2026.2/LICENSE" "$engine_stage/runtime/CP2K-LICENSE.txt"
if [[ -e "$engine" ]]; then mv "$engine" "$engine_stage/previous"; fi
mv "$engine_stage/runtime" "$engine"
echo 'Electron, NSIS and the official CP2K runtime are ready.'
