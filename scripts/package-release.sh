#!/usr/bin/env bash
# Builds release/wallpaper-center-<version>.tar.gz: everything install-end4.sh
# needs, so users do not have to compile anything.
set -euo pipefail

cd "$(dirname "${BASH_SOURCE[0]}")/.."
version="$(node -p 'require("./package.json").version')"
name="wallpaper-center-${version}"
archive="${name}.tar.gz"

npm run build:linux -- --publish never

files=(
    install-end4.sh package.json README.md END4_INTEGRATION.md
    release/wallpaper-center.AppImage
    daemon src integrations docs build/icon.svg
    scripts/patch-end4.mjs scripts/wallpaper-center-favorite
)
if [ -f LICENSE ]; then
    files+=(LICENSE)
fi

# The installer expects the same layout as the repository.
tar --owner=0 --group=0 --exclude=src/renderer --transform "s,^,${name}/," \
    -czf "release/${archive}" "${files[@]}"
(cd release && sha256sum "$archive" > "${archive}.sha256")
echo "release/${archive}"
