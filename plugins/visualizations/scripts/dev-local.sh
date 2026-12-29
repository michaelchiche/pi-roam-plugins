#!/usr/bin/env bash
# Use the installed matching release on Linux x64 until its exact SDK is published on npm.
set -euo pipefail
case ${2:-visualizations} in
  visualizations|flint|d2|code-diff|annotations) cd "$(dirname "$0")/../../${2:-visualizations}" ;;
  *) echo 'Unknown plugin' >&2; exit 1 ;;
esac
release=$(realpath "${1:?Pass the installed release directory containing node_modules and node/bin}")
[[ ! -e node_modules && $(uname -sm) == 'Linux x86_64' && -x "$release/node/bin/esbuild" ]] || { echo 'Expected a clean checkout and a Linux x64 release.' >&2; exit 1; }
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
node - "$release" >"$tmp/package.json" <<'NODE'
const {devDependencies,dependencies}=require('./package.json');
const sdk='@earendil-works/pi-roam';
if(require(`${process.argv[2]}/node_modules/${sdk}/package.json`).version!==devDependencies[sdk])throw Error('Incorrect Pi Roam version');
delete devDependencies[sdk];
if (dependencies?.['satochiche-visualizations']) dependencies['satochiche-visualizations']='file:'+require('node:path').resolve('../visualizations');
console.log(JSON.stringify({private:true, devDependencies, dependencies}));
NODE
(cd "$tmp" && npm install --install-links --legacy-peer-deps --ignore-scripts --no-audit --no-fund)
cp -a "$release/node_modules" node_modules
# Prefer the requested npm packages over linked directories in a locally augmented release.
for package in "$tmp"/node_modules/*; do
  [[ ! -d $package ]] && continue
  destination=node_modules/${package##*/}
  [[ ! -L $destination ]] || unlink "$destination"
done
cp -an "$tmp/node_modules/." node_modules/
cp --remove-destination "$release/node/bin/esbuild" node_modules/@esbuild/linux-x64/bin/esbuild
if [[ -L node_modules/@earendil-works/pi-env/bin ]]; then
  unlink node_modules/@earendil-works/pi-env/bin
  cp -rL "$release/pi-env" node_modules/@earendil-works/pi-env/bin
fi
ln -sf ../@earendil-works/pi-roam/dist/pi-roam.js node_modules/.bin/pi-roam
npm run --if-present assets
