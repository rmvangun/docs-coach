// Spike: the plugin polls a spool folder. A request file req-<id>.json holds
// { prompt }. The plugin answers with $.model.complete and writes
// rep-<id>.json holding { text, model, ms }. The folder is the value of the
// SPOOL_SPIKE_DIR environment variable.
import type { Register } from 'claude-code'

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    const dir = await $.env.get('SPOOL_SPIKE_DIR')
    if (dir) {
      let isBusy = false
      $.clock.every(250, async () => {
        if (isBusy) return
        isBusy = true
        try {
          const entries = await $.fs.list(dir)
          for (const f of entries) {
            if (!/^req-.*\.json$/.test(f.name)) continue
            const path = `${dir}/${f.name}`
            const req = JSON.parse(await $.fs.read(path))
            await $.fs.remove(path)
            const t0 = await $.clock.now()
            const model = await $.session.model()
            const r = await $.model.complete({ model, prompt: req.prompt, maxTokens: 200 })
            const t1 = await $.clock.now()
            const out = r.isAnswered
              ? { text: r.text, model: r.model, ms: t1 - t0 }
              : { error: r.reason, ms: t1 - t0 }
            await $.fs.write(`${dir}/${f.name.replace('req-', 'rep-')}`, JSON.stringify(out))
          }
        } finally {
          isBusy = false
        }
      })
    }
    return next(e)
  })
}
