#!/usr/bin/env bash
# Smoke test: start the slop binary under a throwaway HOME, check that it
# comes up as profile=slop on :5688 and serves the webui, then stop it.
set -euo pipefail
BIN=${1:?usage: smoke.sh <aw-tauri binary>}
PORT=${SLOP_PORT:-5688}
TMPHOME=$(mktemp -d)
trap 'kill "$PID" 2>/dev/null || true; rm -rf "$TMPHOME"' EXIT

HOME=$TMPHOME XDG_CONFIG_HOME=$TMPHOME/.config XDG_DATA_HOME=$TMPHOME/.local/share \
  XDG_CACHE_HOME=$TMPHOME/.cache AW_DISABLE_AUTO_UPDATE=1 \
  "$BIN" --daemon >"$TMPHOME/run.log" 2>&1 &
PID=$!

for _ in $(seq 1 60); do
  if curl -sf "http://127.0.0.1:$PORT/api/0/info" >"$TMPHOME/info.json"; then break; fi
  sleep 1
done
if ! test -s "$TMPHOME/info.json"; then cat "$TMPHOME/run.log"; echo "server did not come up on :$PORT"; exit 1; fi
cat "$TMPHOME/info.json"; echo
python3 -c "import json,sys; i=json.load(open(sys.argv[1])); assert i['profile']=='slop', i" "$TMPHOME/info.json"
curl -sf "http://127.0.0.1:$PORT/" | grep -q "<title>ActivityWatch" || { echo "webui not served"; exit 1; }
echo "smoke OK"
