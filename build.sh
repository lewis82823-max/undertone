#!/usr/bin/env bash
# Wraps src/app.html in a full HTML document so it can be self-hosted.
set -euo pipefail
cd "$(dirname "$0")"
{
  echo '<!doctype html>'
  echo '<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover"></head><body>'
  cat src/app.html
  echo '</body></html>'
} > index.html
echo "Built index.html"
