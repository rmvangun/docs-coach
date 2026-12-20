#!/bin/sh
# Usage: run-p.sh <label> <claude args...>. Runs claude -p in a clean cwd and
# prints seconds, model, cost and result from the JSON output.
label=$1; shift
cd /private/tmp/claude-501/s/129284881616/scratchpad/clean || exit 1
s=$(python3 -c 'import time;print(time.time())')
perl -e 'alarm 120; exec @ARGV' claude -p --output-format json "$@" < /dev/null > "$OUT/$label.json" 2> "$OUT/$label.err"
rc=$?
e=$(python3 -c 'import time;print(time.time())')
python3 -I - "$label" "$rc" "$s" "$e" "$OUT/$label.json" <<'PY'
import json,sys
label,rc,s,e,f=sys.argv[1:]
try:
    d=json.load(open(f))
    print(f"{label}: rc={rc} wall={float(e)-float(s):.1f}s api_ms={d.get('duration_api_ms')} turns={d.get('num_turns')} cost=${d.get('total_cost_usd'):.4f} models={list(d.get('modelUsage',{}))} err={d.get('is_error')} result={str(d.get('result'))[:120]!r}")
except Exception as x:
    print(f"{label}: rc={rc} wall={float(e)-float(s):.1f}s parse-fail {x}")
PY
