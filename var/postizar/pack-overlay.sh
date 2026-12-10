#!/bin/bash
# Packs the built apps into a folder that var/postizar/Dockerfile.overlay can build from.
set -euo pipefail
ROOT=$(cd "$(dirname "$0")/../.." && pwd)
OUT="$ROOT/postizar-overlay"
if [ $# -gt 0 ]; then OUT="$1"; fi
rm -rf "$OUT"; mkdir -p "$OUT"
cp -a "$ROOT/apps/frontend/.next" "$OUT/frontend-next"
rm -rf "$OUT/frontend-next/cache" "$OUT/frontend-next/trace" "$OUT/frontend-next/trace-build"
grep -rl "$ROOT" "$OUT/frontend-next" --include='required-server-files.*' | xargs -r sed -i "s#$ROOT#/app#g"
cp -a "$ROOT/apps/frontend/public" "$OUT/frontend-public"
cp -a "$ROOT/apps/backend/dist" "$OUT/backend-dist"
cp -a "$ROOT/apps/orchestrator/dist" "$OUT/orchestrator-dist"
cp "$ROOT/var/postizar/Dockerfile.overlay" "$OUT/Dockerfile"
echo "packed to $OUT"
