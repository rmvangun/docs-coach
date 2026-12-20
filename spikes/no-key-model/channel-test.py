# Starts a held-open claude -p session with the probe as a development channel.
# It sends one prompt, waits, and prints what the session did when the probe
# pushed notifications/claude/channel 3 seconds after initialize.
import subprocess, json, time, os, sys, threading, queue
here = os.path.dirname(os.path.abspath(__file__))
env = {k: os.environ[k] for k in ('HOME', 'USER', 'PATH')}
p = subprocess.Popen(['claude','-p','--input-format','stream-json','--output-format','stream-json','--verbose','--model','haiku','--tools','',
  '--no-session-persistence','--setting-sources','','--strict-mcp-config','--mcp-config',os.path.join(here,'mcp-channel.json'),
  '--dangerously-load-development-channels','server:probe','--debug-file','/private/tmp/claude-501/s/129284881616/scratchpad/channel-debug.log','--system-prompt','Be brief.'],
  stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True, env=env, cwd='/private/tmp/claude-501/s/129284881616/scratchpad/clean')
q = queue.Queue()
threading.Thread(target=lambda: [q.put(l) for l in p.stdout], daemon=True).start()
t0 = time.time()
p.stdin.write(json.dumps({'type':'user','message':{'role':'user','content':'Say: ready'}})+'\n'); p.stdin.flush()
while time.time()-t0 < 25:
    try: l = q.get(timeout=1)
    except queue.Empty: continue
    d = json.loads(l)
    t = d.get('type')
    txt = ''
    if t == 'assistant': txt = ' '.join(b.get('text','') for b in d['message']['content'] if b.get('type')=='text')
    if t == 'user': txt = json.dumps(d['message']['content'])[:200]
    if t == 'result': txt = f"result={d.get('result')!r}"
    if t != 'stream_event' and True: print(f"{time.time()-t0:5.1f}s {t}/{d.get('subtype','')} {txt[:200]}")
p.terminate()
print('stderr:', p.stderr.read()[:300])
