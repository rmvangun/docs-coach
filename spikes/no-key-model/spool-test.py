# Starts a held-open headless session with the spool plugin loaded, lets it go
# idle, then drops request files and times how long the reply file takes.
import subprocess, json, time, os, glob, shutil
here = os.path.dirname(os.path.abspath(__file__))
cwd = '/private/tmp/claude-501/s/129284881616/scratchpad/clean'
spool = cwd + '/spool'
shutil.rmtree(spool, ignore_errors=True); os.makedirs(spool)
env = {k: os.environ[k] for k in ('HOME', 'USER', 'PATH')}; env['SPOOL_SPIKE_DIR'] = spool
p = subprocess.Popen(['claude','-p','--input-format','stream-json','--output-format','stream-json','--verbose','--model','sonnet','--tools','',
  '--no-session-persistence','--setting-sources','','--strict-mcp-config','--plugin-dir',os.path.join(here,'spool-plugin'),
  '--debug-file','/private/tmp/claude-501/s/129284881616/scratchpad/spool-debug.log'],
  stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, text=True, env=env, cwd=cwd)
p.stdin.write(json.dumps({'type':'user','message':{'role':'user','content':'Say: ready'}})+'\n'); p.stdin.flush()
for l in p.stdout:
    if json.loads(l).get('type') == 'result': break
print('first turn done; session idle')
time.sleep(3)
for i, text in enumerate(['Reply with exactly: pong', 'In one sentence, what makes a good opening line in a README?', 'Reply with exactly: pong']):
    t0 = time.time()
    open(f'{spool}/req-{i}.tmp','w').write(json.dumps({'prompt': text}))
    os.rename(f'{spool}/req-{i}.tmp', f'{spool}/req-{i}.json')
    while not os.path.exists(f'{spool}/rep-{i}.json') and time.time()-t0 < 30: time.sleep(0.05)
    time.sleep(0.1)
    try: r = json.load(open(f'{spool}/rep-{i}.json'))
    except Exception as x: r = {'error': 'no reply: %s' % x}
    print(f"req {i}: wall={time.time()-t0:.2f}s model_ms={r.get('ms')} model={r.get('model')} text={str(r.get('text', r.get('error')))[:70]!r}")
p.stdin.close(); p.terminate()
