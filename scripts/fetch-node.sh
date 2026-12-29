#!/bin/sh
# Copyright (C) 2024-2026 Swissmakers GmbH
# Author: Michael André Reber
# License: AGPL-3.0-or-later
# https://github.com/getmatinee/matinee
#
# Downloads a Node.js release archive into a directory unless it is already there, and keeps it only when it matches the SHASUMS256.txt of that release

set -eu

usage="usage: scripts/fetch-node.sh <version> <archive> <directory>"
version="${1:?$usage}"
archive="${2:?$usage}"
dir="${3:?$usage}"

if [ -f "$dir/$archive" ]; then
    exit 0
fi
mkdir -p "$dir"
base="https://nodejs.org/dist/v$version"
expected="$(curl -fsSL "$base/SHASUMS256.txt" | awk -v name="$archive" '$2 == name { print $1 }')"
if [ -z "$expected" ]; then
    echo "error: $archive is not listed in the SHASUMS256.txt of Node.js $version" >&2
    exit 1
fi
curl -fsSL -o "$dir/$archive.part" "$base/$archive"
echo "$expected  $dir/$archive.part" | sha256sum -c -
mv "$dir/$archive.part" "$dir/$archive"
