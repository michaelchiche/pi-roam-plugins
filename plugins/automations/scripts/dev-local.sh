#!/usr/bin/env bash
# Use a matching installed Linux x64 release when this exact Roam SDK isn't on npm.
set -euo pipefail
cd "$(dirname "$0")/.."
release=${1:?Provide the root of the installed Pi Roam release (containing node_modules and node/bin)}
release=$(realpath "$release")
[[ ! -e node_modules ]] || { echo 'Run only in a clean checkout without node_modules.' >&2; exit 1; }
[[ $(uname -sm) == 'Linux x86_64' && -x "$release/node/bin/esbuild" && -d "$release/pi-env" ]]
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
node - "$release" >"$tmp/package.json" <<'NODE'
const {devDependencies}=require('./package.json');
const sdk='@earendil-works/pi-roam';
if(require(`${process.argv[2]}/node_modules/${sdk}/package.json`).version!==devDependencies[sdk])throw Error('Incorrect Pi Roam version');
delete devDependencies[sdk];
console.log(JSON.stringify({private:true, devDependencies}));
NODE
(cd "$tmp" && npm install --ignore-scripts)
cp -a "$release/node_modules" node_modules
cp -an "$tmp/node_modules/." node_modules/
# Release tarballs keep native executables outside node_modules. Replace the two relative links in our copy only.
cp --remove-destination "$release/node/bin/esbuild" node_modules/@esbuild/linux-x64/bin/esbuild
if [[ -L node_modules/@earendil-works/pi-env/bin ]]; then
  unlink node_modules/@earendil-works/pi-env/bin
  cp -rL "$release/pi-env" node_modules/@earendil-works/pi-env/bin
fi
ln -sf ../@earendil-works/pi-roam/dist/pi-roam.js node_modules/.bin/pi-roam
