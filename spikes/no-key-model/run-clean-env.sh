#!/bin/sh
# Same as run-p.sh, but with a minimal environment: only HOME, USER, PATH and TMPDIR.
# This is close to what a plain terminal gives a child process.
label=$1; shift
cd /private/tmp/claude-501/s/129284881616/scratchpad/clean || exit 1
s=$(python3 -c 'import time;print(time.time())')
env -i HOME="$HOME" USER="$USER" PATH="$PATH" TMPDIR="${TMPDIR:-/tmp}" perl -e 'alarm 120; exec @ARGV' claude -p --output-format json "$@" < /dev/null > "$OUT/$label.json" 2> "$OUT/$label.err"
rc=$?
e=$(python3 -c 'import time;print(time.time())')
python3 -I - "$label" "$rc" "$s" "$e" "$OUT/$label.json" "$OUT/$label.err" <<'PY'
import json,sys
label,rc,s,e,f,ef=sys.argv[1:]
try:
    d=json.load(open(f))
    print(f"{label}: rc={rc} wall={float(e)-float(s):.1f}s api_ms={d.get('duration_api_ms')} cost=${d.get('total_cost_usd',0):.4f} models={list(d.get('modelUsage',{}))} err={d.get('is_error')} result={str(d.get('result'))[:160]!r}")
except Exception as x:
    print(f"{label}: rc={rc} parse-fail {x}; stderr={open(ef).read()[:300]!r}")
PY
