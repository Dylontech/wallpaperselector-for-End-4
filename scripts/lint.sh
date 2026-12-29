#!/usr/bin/env bash
# Checks the syntax of every script in the repository.
set -euo pipefail

cd "$(dirname "${BASH_SOURCE[0]}")/.."
git ls-files -z '*.js' '*.mjs' | xargs -0 -n1 -P4 node --check
git ls-files -z '*.sh' | xargs -0 -n1 bash -n
sh -n scripts/wallpaper-center-favorite
