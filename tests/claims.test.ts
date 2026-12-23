import { describe, expect, test } from 'claude-code/testing'

import { checkClaim, claimPrompt, excerptsFor, extractClaims, nodeMinOf, parseClaimReply, type Claim, type Repo } from '../lib/claims'
import { blockText, insertedBlocks, refreshOf, staleNoteText, staleOf, trackBlocks } from '../lib/fresh'
import { noteProblem, NOTE_MAX } from '../lib/notes'
import { gatherRepo, repoRootOf, type Files } from '../lib/repo'
import { classifyEdit, type Offered } from '../lib/rules'

const REPO: Repo = {
  name: 'docs-coach',
  bins: [],
  scripts: { build: 'node build.mjs', check: 'npm run build' },
  version: '0.1.0',
  nodeMin: 20,
  found: ['README.md'],
  files: ['README.md', 'lib/rules.ts', 'package.json'],
  isComplete: true,
  text: 'const port = 3000\nprocess.env.TOKEN\n',
  ports: [3000],
  usesEnv: true,
}

const verdictOf = (paragraph: string, kind: Claim['kind']) => {
  const claim = extractClaims(paragraph, 'docs-coach').find(one => one.kind === kind)
  if (claim === undefined) throw new Error(`No ${kind} claim in: ${paragraph}`)
  return { claim, verdict: checkClaim(claim, REPO) }
}

describe('claims: extraction', () => {
  test('finds a script in code and in plain words', async () => {
    const found = extractClaims('Run `npm run dev` first, then npm run build.')
    expect(found.map(one => one.shown)).toEqual(['npm run dev', 'npm run build'])
  })

  test('finds a path, a port, a version, and a variable', async () => {
    const found = extractClaims('Open `src/main.ts`. The editor listens on `localhost:8080`. It needs Node 16. Set `API_KEY`.')
    expect(found.map(one => one.kind).sort()).toEqual(['env', 'path', 'port', 'version'])
  })

  test('skips a path that leaves the repository', async () => {
    expect(extractClaims('Open `docs/../../outside.md` and `../up/file.md`.')).toEqual([])
  })

  test('reads a fenced shell block and skips other fences', async () => {
    const shell = extractClaims('Run it:\n\n```bash\nnpm run dev\n```')
    const other = extractClaims('Run it:\n\n```ts\nnpm run dev\n```')
    expect(shell.map(one => one.shown)).toEqual(['npm run dev'])
    expect(other).toEqual([])
  })

  test('finds no claim in plain prose', async () => {
    expect(extractClaims('The editor helps a person write a section of a doc.')).toEqual([])
  })

  test('every quote has six words or fewer and is in the paragraph', async () => {
    const paragraph = 'Start with `npm run dev --port 9000` and open `src/missing.ts`.'
    for (const claim of extractClaims(paragraph)) {
      expect(claim.quote.split(/\s+/).length <= 6).toBe(true)
      expect(paragraph.includes(claim.quote)).toBe(true)
    }
  })
})

describe('claims: checks', () => {
  test('a script that is not in package.json is a mismatch that lists the scripts', async () => {
    const { verdict } = verdictOf('Run `npm run dev` now.', 'script')
    expect(verdict.state).toBe('mismatch')
    if (verdict.state === 'mismatch') {
      expect(verdict.text).toContain('`npm run dev`')
      expect(verdict.text).toContain('`build`')
      expect(verdict.text.length <= NOTE_MAX).toBe(true)
    }
  })

  test('a script that exists is ok', async () => {
    expect(verdictOf('Run `npm run build` now.', 'script').verdict.state).toBe('ok')
  })

  test('a path that does not exist is a mismatch, and one that exists is ok', async () => {
    expect(verdictOf('Open `src/missing.ts` now.', 'path').verdict.state).toBe('mismatch')
    expect(verdictOf('Open `README.md` now.', 'path').verdict.state).toBe('ok')
  })

  test('a port and a version that differ from the repository are mismatches', async () => {
    expect(verdictOf('It listens on `localhost:8080`.', 'port').verdict.state).toBe('mismatch')
    expect(verdictOf('It listens on `localhost:3000`.', 'port').verdict.state).toBe('ok')
    expect(verdictOf('It needs Node 16.', 'version').verdict.state).toBe('mismatch')
    expect(verdictOf('Version 2.0.0 of docs-coach is out.', 'version').verdict.state).toBe('mismatch')
    expect(verdictOf('Version 0.1.0 of docs-coach is out.', 'version').verdict.state).toBe('ok')
  })

  test('an unknown flag of a tool that the repository does not own gives no verdict', async () => {
    const claim = extractClaims('Use `git log --oneline` to see it.').find(one => one.kind === 'flag')
    expect(claim === undefined || checkClaim(claim, REPO).state !== 'mismatch').toBe(true)
  })

  test('a repository with no scripts gives no verdict for a script', async () => {
    const claim = extractClaims('Run `npm run dev` now.')[0]
    if (claim === undefined) throw new Error('No claim.')
    expect(checkClaim(claim, { ...REPO, scripts: undefined }).state).not.toBe('mismatch')
  })

  test('each mismatch note passes the note rules and never gives a fix', async () => {
    const paragraph = 'Run `npm run dev` and open `src/missing.ts`. It listens on `localhost:8080` and needs Node 16.'
    const notes = extractClaims(paragraph, 'docs-coach').flatMap(claim => {
      const verdict = checkClaim(claim, REPO)
      return verdict.state === 'mismatch' ? [{ text: verdict.text, quote: claim.quote }] : []
    })
    expect(notes.length).toBeGreaterThan(2)
    for (const note of notes) expect(noteProblem({ ...note, kind: 'claim' }, paragraph)).toBeUndefined()
  })
})

describe('claims: model fallback', () => {
  test('reads a reply and refuses text that is not JSON', async () => {
    expect(parseClaimReply('{"mismatches":[{"claim":"--fast","text":"`--fast` is not an option."}]}')).toEqual([
      { claim: '--fast', text: '`--fast` is not an option.' },
    ])
    expect(parseClaimReply('no idea')).toEqual([])
  })

  test('the prompt holds the claim and its excerpts', async () => {
    const claim = extractClaims('Use `docs-coach --fast`.')[0]
    if (claim === undefined) throw new Error('No claim.')
    expect(claimPrompt([{ claim, excerpts: ['line one'] }], 'facts').includes('--fast')).toBe(true)
  })

  test('reads the lowest Node major from engines and .nvmrc', async () => {
    expect(nodeMinOf('>=20', undefined)).toBe(20)
    expect(nodeMinOf(undefined, 'v18.1.0\n')).toBe(18)
    expect(nodeMinOf(undefined, undefined)).toBe(undefined)
  })
})

// A small repository in memory.
const memory = (tree: Record<string, string>): Files => ({
  read: async path => {
    const found = tree[path]
    if (found === undefined) throw new Error('missing')
    return found
  },
  exists: async path => path in tree || Object.keys(tree).some(one => one.startsWith(`${path}/`)),
  list: async path => {
    const names = new Map<string, string>()
    for (const full of Object.keys(tree)) {
      if (!full.startsWith(`${path}/`)) continue
      const rest = full.slice(path.length + 1)
      const [first = '', ...more] = rest.split('/')
      names.set(first, more.length > 0 ? 'dir' : 'file')
    }
    return [...names].map(([name, kind]) => ({ name, kind }))
  },
})

describe('repository facts', () => {
  const tree = {
    '/r/package.json': JSON.stringify({ name: 'demo', version: '1.2.3', scripts: { start: 'node server.js' }, engines: { node: '>=20' } }),
    '/r/server.js': 'const port = process.env.PORT ?? 4000\nlisten(4000)\n',
    '/r/README.md': '# Demo',
    '/r/docs/guide.md': '# Guide',
  }

  test('finds the root from a folder inside it', async () => {
    expect(await repoRootOf(memory(tree), '/r/docs', '/r/docs')).toBe('/r')
  })

  test('reads the scripts, the version, the port, and the existing paths', async () => {
    const claims = extractClaims('Open `README.md` and `src/gone.ts`. It listens on `localhost:4000`.')
    const repo = await gatherRepo(memory(tree), '/r', '/r/docs', claims)
    expect(repo.scripts).toEqual({ start: 'node server.js' })
    expect(repo.version).toBe('1.2.3')
    expect(repo.nodeMin).toBe(20)
    expect(repo.ports).toContain(4000)
    expect(repo.found).toContain('README.md')
    expect(repo.found).not.toContain('src/gone.ts')
  })

  test('does not test a path with a parent segment', async () => {
    const claims: Claim[] = [{ kind: 'path', shown: 'docs/../../r/README.md', quote: 'x' }]
    const repo = await gatherRepo(memory(tree), '/r', '/r/docs', claims)
    expect(repo.found).toEqual([])
  })

  test('leaves a file with a credential name out of the text', async () => {
    const files = {
      ...tree,
      '/r/config/secrets.yaml': 'port: 9999\n',
      '/r/src/auth.ts': 'const port = 7777\n',
    }
    const repo = await gatherRepo(memory(files), '/r', '/r', extractClaims('It listens on `localhost:4000`.'))
    expect(repo.ports).not.toContain(9999)
    expect(repo.ports).toContain(7777)
  })
})

describe('excerpts for the model', () => {
  test('leave out a line that may hold a credential', () => {
    const claim = extractClaims('Pass `--region` to it.')[0] as Claim
    const lines = ['--region us-east-1', 'region_token = "abcdef"', 'const secretRegion = --region', 'x = AKIAABCDEFGHIJKLMNOP --region'].join('\n')
    expect(excerptsFor(claim, lines)).toEqual(['--region us-east-1'])
  })
})

describe('stale blocks', () => {
  const code = 'npm ci\nnpm run build\nnpm run check'
  const scaffold = '## Install\n\n```bash\n' + code + '\n```\n'

  test('lists the fenced blocks of the inserted text', async () => {
    const [block] = insertedBlocks([scaffold, '```mermaid\ngraph TD\n  A["Build"] --> B["Check"]\n```'])
    expect(block).toEqual({ kind: 'code', lang: 'bash', text: code })
    expect(insertedBlocks([scaffold, '```mermaid\ngraph TD\n  A --> B\n```']).map(one => one.kind)).toEqual(['code', 'mermaid'])
  })

  test('finds the source file of a block from the brief or from the known blocks', async () => {
    const brief = { topics: [{ id: 'install', title: 'Install', source: 'README.md', level: 'required' as const, facts: [], code: { lang: 'bash', text: code } }] }
    const blocks = insertedBlocks([scaffold])
    expect(trackBlocks(blocks, brief, { 'README.md': '/repo/README.md' }, {})).toEqual([{ ...blocks[0], source: 'README.md', file: '/repo/README.md' }])
    expect(trackBlocks(blocks, { topics: [] }, {}, { [code]: { source: 'docs/a.md', file: '/repo/docs/a.md' } })[0]?.file).toBe('/repo/docs/a.md')
    expect(trackBlocks(blocks, { topics: [] }, {}, {})).toEqual([])
  })

  test('a block that the file still holds is not stale', async () => {
    const [tracked] = trackBlocks(insertedBlocks([scaffold]), { topics: [] }, {}, { [code]: { source: 'README.md', file: '/repo/README.md' } })
    if (tracked === undefined) throw new Error('No block.')
    expect(staleOf(tracked, `Intro\n\n${code}\n\nMore`)).toBeUndefined()
  })

  test('a changed file marks the block and offers the new lines as a verbatim block', async () => {
    const [tracked] = trackBlocks(insertedBlocks([scaffold]), { topics: [] }, {}, { [code]: { source: 'README.md', file: '/repo/README.md' } })
    if (tracked === undefined) throw new Error('No block.')
    const stale = staleOf(tracked, 'npm ci\nnpm run compile\nnpm run check\n')
    expect(stale?.isGone).toBe(false)
    expect(stale?.block).toBe(blockText(tracked))
    expect(stale?.fresh).toBe('```bash\nnpm ci\nnpm run compile\nnpm run check\n```')
  })

  test('a missing file marks the block and offers no replacement', async () => {
    const [tracked] = trackBlocks(insertedBlocks([scaffold]), { topics: [] }, {}, { [code]: { source: 'README.md', file: '/repo/README.md' } })
    if (tracked === undefined) throw new Error('No block.')
    const stale = staleOf(tracked, undefined)
    expect(stale?.isGone).toBe(true)
    expect(stale?.fresh).toBeUndefined()
  })

  test('a changed diagram has no replacement', async () => {
    const [tracked] = trackBlocks(insertedBlocks(['```mermaid\ngraph TD\n  A["Build"] --> B["Check"]\n```']), { topics: [] }, {}, { 'graph TD\n  A["Build"] --> B["Check"]': { source: 'docs/flow.md', file: '/repo/docs/flow.md' } })
    if (tracked === undefined) throw new Error('No block.')
    const stale = staleOf(tracked, 'The stages are Build and Test.')
    expect(stale?.isGone).toBe(false)
    expect(stale?.fresh).toBeUndefined()
  })

  test('refreshOf needs both end lines and gives a part that differs', async () => {
    expect(refreshOf(code, 'unrelated')).toBeUndefined()
    expect(refreshOf(code, code)).toBeUndefined()
    expect(refreshOf(code, 'npm ci\nnpm run b\nnpm run check')).toBe('npm ci\nnpm run b\nnpm run check')
  })

  test('the note text names the file and fits a note', async () => {
    expect(staleNoteText({ source: 'README.md', isGone: false })).toContain('README.md')
    expect(staleNoteText({ source: 'x'.repeat(300), isGone: true }).length <= NOTE_MAX).toBe(true)
  })
})

describe('the edit rules for a refresh', () => {
  const old = '```bash\nnpm ci\n```'
  const fresh = '```bash\nnpm install\n```'
  const before = `Intro\n\n${old}\n`
  const from = before.indexOf(old)
  const offered: Offered = { kind: 'refresh', from, to: from + old.length, text: fresh }
  const edit = { from, to: from + old.length, insert: fresh }

  test('allows the offered block', async () => {
    expect(classifyEdit({ event: 'input.refresh', mark: 'refresh', edits: [edit], before }, offered).isAllowed).toBe(true)
  })

  test('refuses a block that differs from the offer', async () => {
    const other = { ...edit, insert: '```bash\nrm -rf /\n```' }
    expect(classifyEdit({ event: 'input.refresh', mark: 'refresh', edits: [other], before }, offered).isAllowed).toBe(false)
  })

  test('refuses a range that differs from the offer and a missing offer', async () => {
    expect(classifyEdit({ event: 'input.refresh', mark: 'refresh', edits: [{ ...edit, from: 0 }], before }, offered).isAllowed).toBe(false)
    expect(classifyEdit({ event: 'input.refresh', mark: 'refresh', edits: [edit], before }, undefined).isAllowed).toBe(false)
  })

  test('refuses a refresh that replaces text other than a fenced block', async () => {
    const text = 'Some sentence.'
    const textBefore = `${text}\n`
    const prose: Offered = { kind: 'refresh', from: 0, to: text.length, text: fresh }
    expect(classifyEdit({ event: 'input.refresh', mark: 'refresh', edits: [{ from: 0, to: text.length, insert: fresh }], before: textBefore }, prose).isAllowed).toBe(false)
  })

  test('refuses a refresh that adds more than one block', async () => {
    const two = `${fresh}\n\n${fresh}`
    const wide: Offered = { ...offered, text: two }
    expect(classifyEdit({ event: 'input.refresh', mark: 'refresh', edits: [{ ...edit, insert: two }], before }, wide).isAllowed).toBe(false)
  })
})
