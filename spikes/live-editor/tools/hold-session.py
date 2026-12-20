# Starts a headless Claude Code session with the plugin, calls open_editor,
# prints the URL and the process ids, then holds the session open until killed.
# usage: hold-session.py <model> <out-file>
import subprocess, json, os, sys, re, time
here = os.path.dirname(os.path.abspath(__file__))
plug = os.path.join(here, '..', 'plugin')
model, outf = sys.argv[1], sys.argv[2]
env = {k: os.environ[k] for k in ('HOME', 'USER', 'PATH')}
p = subprocess.Popen(['claude','-p','--input-format','stream-json','--output-format','stream-json','--verbose','--model',model,
  '--no-session-persistence','--setting-sources','','--plugin-dir',plug,'--dangerously-skip-permissions'],
  stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, text=True, env=env, cwd='/private/tmp')
p.stdin.write(json.dumps({'type':'user','message':{'role':'user','content':'Call the open_editor tool of the live-editor server and tell me the URL it returned.'}})+'\n'); p.stdin.flush()
url = None
for l in p.stdout:
    j = json.loads(l)
    if j.get('type') == 'user':
        m = re.search(r'http://127\.0\.0\.1:\d+/\?t=[0-9a-f]+', json.dumps(j))
        if m: url = m.group(0)
    if j.get('type') == 'result': break
open(outf, 'w').write(json.dumps({'claude_pid': p.pid, 'model': model, 'url': url}))
print('ready', p.pid, url, flush=True)
p.wait()
