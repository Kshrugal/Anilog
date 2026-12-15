#!/usr/bin/env bash
# Download only into temporary storage. Extract the catalogue tables only.
set -euo pipefail
source_url=https://dl.vndb.org/dump/
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
curl -fsS --retry 2 --max-time 45 "$source_url" -o "$work/list"
file=$(grep -Eo 'vndb-db-[0-9]{4}-[0-9]{2}-[0-9]{2}\.tar\.zst' "$work/list" | sort -u | tail -1)
snapshot=${file#vndb-db-}
snapshot=${snapshot%.tar.zst}
curl -fsS --retry 2 --max-time 300 --max-filesize 536870912 "$source_url$file" -o "$work/db.zst"
node -e "require('node:fs').createReadStream(process.argv[1]).pipe(require('node:zlib').createZstdDecompress()).pipe(process.stdout)" "$work/db.zst" |
  tar -xf - -C "$work" db/extlinks db/releases_extlinks db/releases db/releases.header db/releases_vn db/releases_titles db/vn_titles db/tags_vn
node scripts/build-steam-vns.mjs "$work/db" "$snapshot"
