// Answers the live-editor server's coach requests with the session model.
// The server writes spool/<sessionId>/req-<id>.json holding { prompt, system }.
// This module reads it and writes rep-<id>.json holding the note and timings.
import type { Register } from 'claude-code'

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    const id = await $.session.id()
    const dir = `${$.plugin.root}/spool/${id}`
    let isBusy = false
    $.clock.every(100, async () => {
      if (isBusy) return
      isBusy = true
      try {
        if (!(await $.fs.exists(dir))) return
        for (const f of await $.fs.list(dir)) {
          if (!/^req-.*\.json$/.test(f.name)) continue
          const path = `${dir}/${f.name}`
          const req = JSON.parse(await $.fs.read(path))
          await $.fs.remove(path)
          const t0 = await $.clock.now()
          const model = await $.session.model()
          const r = await $.model.complete({ model, system: req.system, prompt: req.prompt, maxTokens: 120 })
          const t1 = await $.clock.now()
          const out = r.isAnswered
            ? { text: r.text, model: r.model, t0, t1 }
            : { error: r.reason, model, t0, t1 }
          await $.fs.write(`${dir}/${f.name.replace('req-', 'rep-')}`, JSON.stringify(out))
        }
      } finally {
        isBusy = false
      }
    })
    return next(e)
  })
}
