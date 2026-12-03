#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
entangled tangle --force
grep -rhoE '\{\.[a-z]+ file=[^ }]+' docs --include='*.qmd' | sed 's/.* file=//' | sort -u |
while read -r f; do
  [ -f "$f" ] || continue
  sed -i 's/[[:space:]]*$//' "$f"
  if head -c2 "$f" | grep -q "^#!"; then chmod 755 "$f"; else chmod 644 "$f"; fi
done
