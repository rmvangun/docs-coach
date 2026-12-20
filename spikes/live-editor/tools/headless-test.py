# Starts a held-open headless session with the plugin, calls open_editor,
# then drives the HTTP API like the page does: PUT a draft, wait for the SSE note.
import subprocess, json, time, os, sys, re, urllib.request, urllib.error, threading
here = os.path.dirname(os.path.abspath(__file__))
plug = os.path.join(here, '..', 'plugin')
log = sys.argv[1] if len(sys.argv) > 1 else '/tmp/live-editor-debug.log'
env = {k: os.environ[k] for k in ('HOME', 'USER', 'PATH')}
p = subprocess.Popen(['claude','-p','--input-format','stream-json','--output-format','stream-json','--verbose','--model','sonnet',
  '--no-session-persistence','--setting-sources','','--plugin-dir',plug,'--dangerously-skip-permissions','--debug-file',log],
  stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, text=True, env=env, cwd='/private/tmp')
print('claude pid', p.pid, flush=True)
p.stdin.write(json.dumps({'type':'user','message':{'role':'user','content':'Call the open_editor tool of the live-editor server and tell me the URL it returned.'}})+'\n'); p.stdin.flush()
url = None
for l in p.stdout:
    j = json.loads(l)
    if j.get('type') == 'user':
        s = json.dumps(j)
        m = re.search(r'http://127\.0\.0\.1:\d+/\?t=[0-9a-f]+', s)
        if m: url = m.group(0)
    if j.get('type') == 'result': break
print('url', url, flush=True)
base, tok = re.match(r'(http://127\.0\.0\.1:\d+)/\?t=([0-9a-f]+)', url).groups()
def call(method, path, body=None, token=tok, headers=None):
    req = urllib.request.Request(f'{base}{path}?t={token}', data=json.dumps(body).encode() if body is not None else None, method=method, headers={'content-type':'application/json', **(headers or {})})
    try:
        with urllib.request.urlopen(req, timeout=20) as r: return r.status, r.read().decode()
    except urllib.error.HTTPError as e: return e.code, e.read().decode()
print('no token  :', call('GET', '/api/draft', token='')[0])
print('bad token :', call('GET', '/api/draft', token='deadbeef')[0])
print('bad host  :', call('GET', '/api/draft', headers={'Host': 'evil.example:80'})[0])
print('bad origin:', call('GET', '/api/draft', headers={'Origin': 'http://evil.example'})[0])
print('good token:', call('GET', '/api/draft')[0])
print('PUT no tok:', call('PUT', '/api/draft', {'text':'x'}, token='')[0])
notes = {}
def sse():
    with urllib.request.urlopen(f'{base}/events?t={tok}', timeout=600) as r:
        ev = None
        for raw in r:
            line = raw.decode().rstrip('\n')
            if line.startswith('event:'): ev = line[6:].strip()
            elif line.startswith('data:') and ev == 'note':
                d = json.loads(line[5:]); notes[d['rev']] = (time.time(), d)
threading.Thread(target=sse, daemon=True).start(); time.sleep(0.5)
texts = ['The quick brown fox jumps over the lazy dog because it was in a hurry to get home before the rain started.',
 'We should utilize the new system in order to facilitate improvements in the overall performance of the team going forward.',
 'I think that maybe the report is probably sort of late, but it could potentially be done by Friday if nothing goes wrong.']
rows = []
for i in range(int(sys.argv[2]) if len(sys.argv) > 2 else 10):
    t = texts[i % 3] + ' ' * 0 + f' Run {i}.'
    key = time.time(); time.sleep(0.4)  # the page waits 400 ms before it saves
    s, b = call('PUT', '/api/draft', {'text': t, 'keyAt': int(key*1000)})
    rev = json.loads(b)['rev']
    while rev not in notes and time.time() - key < 30: time.sleep(0.01)
    at, d = notes.get(rev, (None, {}))
    tm = d.get('timings', {})
    rows.append((time.time() if at is None else at) - key)
    print(f"run {i}: key->note {rows[-1]*1000:.0f} ms | model {tm.get('modelMs')} ms | spool {tm.get('spoolMs')} ms | {d.get('model')} | {len(d.get('text',''))} chars | problems={d.get('problems')} | {d.get('text')!r}", flush=True)
rows.sort(); print('median %.0f ms, min %.0f, max %.0f' % (rows[len(rows)//2]*1000, rows[0]*1000, rows[-1]*1000))
st = call('GET', '/api/state')[1]; print('state', st[:300])
p.stdin.close(); p.terminate(); p.wait(10)
print('claude exited; server alive?', end=' ')
time.sleep(1.5)
try: print(call('GET', '/api/state')[0])
except Exception as e: print('no:', type(e).__name__, e)
