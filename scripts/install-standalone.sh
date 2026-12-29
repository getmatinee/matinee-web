#!/bin/sh
# Copyright (C) 2024-2026 Swissmakers GmbH
# Author: Michael André Reber
# License: AGPL-3.0-or-later
# https://github.com/getmatinee/matinee
#
# Copies the built server with its static files into the directory given as the first argument

set -eu

dest="${1:?usage: scripts/install-standalone.sh <directory>}"
web="$(cd "$(dirname "$0")/.." && pwd)"

mkdir -p "$dest/.next" "$dest/public"
cp -a "$web/.next/standalone/." "$dest/"
cp -a "$web/.next/static" "$dest/.next/static"
if [ -d "$web/public" ]; then
    cp -a "$web/public/." "$dest/public/"
fi
