import { describe, expect, test } from 'claude-code/testing'

import {
  firstDiff,
  isDocSource,
  keysOf,
  mergeFacts,
  nextSection,
  noteFor,
  parseGrep,
  parsePlan,
  parseVerdicts,
  rankExcerpts,
  webQuery,
  withoutDocFacts,
  withoutSecrets,
  readSnippets,
  sectionsOf,
  snippetFrom,
  snippetTopic,
} from '../lib/research'
import { startDraft } from '../lib/draft'
import { SECRET_PATH } from '../lib/repo'

const LONG = 'The home blueprint also inherits common services from core, including Grafana for observability and more.'
const DOC = `# Home\n\nIntro line.\n\n## Included\n\n${LONG}\n\n\`\`\`bash\n# not a heading\nwindsor init home\n\`\`\`\n\n## Next\n\nShort.\n`

describe('sections', () => {
  test('a heading in a fence does not start a section', () => {
    expect(sectionsOf(DOC).map(one => one.heading)).toEqual(['# Home', '## Included', '## Next'])
  })

  test('the text before the first heading is a section', () => {
    expect(sectionsOf('Lead.\n\n# A\n\nBody.')[0]?.heading).toBe('')
  })

  test('firstDiff gives the first changed place', () => {
    expect(firstDiff('abc', 'abc')).toBe(-1)
    expect(firstDiff('abc', 'abd')).toBe(2)
    expect(firstDiff('abc', 'abcd')).toBe(3)
  })

  test('the section of the edit waits', () => {
    const at = DOC.indexOf('inherits')
    expect(nextSection(DOC, new Set(), at)).toBeUndefined()
    expect(nextSection(DOC, new Set(), DOC.indexOf('Short'))?.heading).toBe('## Included')
    expect(nextSection(DOC, new Set())?.heading).toBe('## Included')
  })

  test('a section that research read does not come again', () => {
    expect(nextSection(DOC, new Set(keysOf(DOC)))).toBeUndefined()
    expect(nextSection(DOC.replace('Grafana', 'Loki'), new Set(keysOf(DOC)))?.heading).toBe('## Included')
  })
})

describe('the plan', () => {
  test('keeps a statement whose quote is in the section', () => {
    const reply = JSON.stringify({
      statements: [
        { quote: 'inherits common services from core', claim: 'Home inherits services from core.', terms: ['grafana', 'x'], web: 'windsor core grafana' },
        { quote: 'words that are not there', claim: 'No.', terms: ['abc'] },
        { quote: 'Grafana for observability', claim: 'Core ships Grafana.', terms: [] },
      ],
    })
    expect(parsePlan(`Here: ${reply}`, LONG)).toEqual([
      { quote: 'inherits common services from core', claim: 'Home inherits services from core.', terms: ['grafana'], web: 'windsor core grafana' },
    ])
  })

  test('a reply that is not JSON gives no statement', () => {
    expect(parsePlan('I do not know.', LONG)).toEqual([])
  })
})

describe('the search', () => {
  test('reads git grep output with context', () => {
    const output = ['kustomize/a.yaml-3-kind: X', 'kustomize/a.yaml:4:name: grafana', 'kustomize/a.yaml-5-ns: y', '--', 'docs/b.md:10:Grafana dashboards'].join('\n')
    expect(parseGrep('core', output)).toEqual([
      { repo: 'core', path: 'kustomize/a.yaml', line: 4, text: '3: kind: X\n4: name: grafana\n5: ns: y' },
      { repo: 'core', path: 'docs/b.md', line: 10, text: '10: Grafana dashboards' },
    ])
  })
})

describe('secrets in an excerpt', () => {
  const secret = /token/i

  test('a context line that looks like a secret goes', () => {
    const one = { repo: 'core', path: 'a.yaml', line: 4, text: '3: token: abc\n4: name: grafana\n5: ns: y' }
    expect(withoutSecrets(one, secret)?.text).toBe('4: name: grafana\n5: ns: y')
  })

  test('an excerpt whose match line looks like a secret goes', () => {
    const one = { repo: 'core', path: 'a.yaml', line: 4, text: '3: kind: X\n4: grafana token: abc' }
    expect(withoutSecrets(one, secret)).toBeUndefined()
  })
})

describe('a path that research does not read', () => {
  test('a dotfile, a dot folder, a private key, and a credential file stay out', () => {
    for (const path of ['.env', '.npmrc', '.netrc', 'deploy/.env.production', '.ssh/config', 'keys/id_rsa', 'id_ed25519.pub', 'tls/server.pem', 'tls/server.key', 'aws/credentials', 'store.p12']) {
      expect(SECRET_PATH.test(path)).toBe(true)
    }
  })

  test('an ordinary file passes', () => {
    for (const path of ['README.md', 'docs/guides/keys.md', 'kustomize/grafana/kustomization.yaml', 'pkg/credentials/provider.go', 'a.b/main.go']) {
      expect(SECRET_PATH.test(path)).toBe(false)
    }
  })
})

describe('the web query', () => {
  const secret = /token|[A-Za-z0-9+/=_-]{32,}/i

  test('a query that looks like a secret does not go', () => {
    expect(webQuery('windsor api token abc123', secret)).toBeUndefined()
    expect(webQuery(`windsor ${'a1B2'.repeat(10)}`, secret)).toBeUndefined()
    expect(webQuery('   ', secret)).toBeUndefined()
  })

  test('a long query keeps its first 12 words', () => {
    const words = Array.from({ length: 20 }, (_, i) => `w${i}`)
    expect(webQuery(words.join('  '), secret)).toBe(words.slice(0, 12).join(' '))
  })
})

describe('the rank', () => {
  test('an excerpt that names more terms comes first', () => {
    const a = { repo: 'core', path: 'a/b/c.md', line: 1, text: '1: grafana' }
    const b = { repo: 'core', path: 'x.yaml', line: 1, text: '1: grafana and observability' }
    const c = { repo: 'core', path: 'kustomize/grafana/k.yaml', line: 1, text: '1: Grafana' }
    expect(rankExcerpts([a, b, c], ['grafana', 'observability'])).toEqual([b, c, a])
  })
})

describe('the verdict', () => {
  const statement = { quote: 'Grafana for observability', claim: 'Core ships Grafana.', terms: ['grafana'] }

  test('keeps confirmed and contradicted results only', () => {
    const reply = JSON.stringify({
      results: [
        { n: 1, state: 'confirmed', fact: 'Core has a Grafana kustomization.', source: 'core:kustomize/a.yaml' },
        { n: 2, state: 'unknown' },
        { n: 3, state: 'contradicted', fact: 'Core has no Loki.', source: 'core:x' },
        { n: 9, state: 'confirmed', fact: 'Out of range.', source: 'x' },
      ],
      snippets: [
        { n: 1, repo: 'core', path: 'docs/b.md', from: 3, to: 5, title: 'Install core' },
        { n: 1, repo: 'core', path: '../x', from: 1, to: 2, title: 'Bad path' },
      ],
    })
    const read = parseVerdicts(reply, 3)
    expect(read.verdicts.map(one => one.n)).toEqual([1])
    expect(read.picks.map(one => one.path)).toEqual(['docs/b.md'])
  })

  test('a contradicted result gives a note on its paragraph', () => {
    const section = `First paragraph.\n\n${LONG}`
    const verdict = { n: 1, state: 'contradicted' as const, fact: 'Core has no Grafana.', source: 'core:x', note: 'Core does not list this service. See core:kustomize.' }
    expect(noteFor(verdict, statement, section)).toEqual({ paragraph: LONG, text: verdict.note, quote: statement.quote })
  })

  test('a note that copies the draft gives nothing', () => {
    const verdict = { n: 1, state: 'contradicted' as const, fact: 'x', source: 'y', note: `Wrong: ${LONG.slice(0, 80)}` }
    expect(noteFor(verdict, statement, LONG)).toBeUndefined()
  })
})

describe('snippets', () => {
  const md = ['# Install', '', 'Run this:', '', '```bash', 'windsor init home', 'windsor up', '```', '', 'Done.'].join('\n')

  test('a range in a Markdown fence gives the whole block', () => {
    expect(snippetFrom(md, 'docs/install.md', 6, 6)).toEqual({ lang: 'bash', text: 'windsor init home\nwindsor up' })
  })

  test('prose of a Markdown file is not code', () => {
    expect(snippetFrom(md, 'docs/install.md', 1, 3)).toBeUndefined()
  })

  test('another file gives its lines with the language of the file', () => {
    expect(snippetFrom('a: 1\nb: 2\nc: 3', 'values.yaml', 2, 3)).toEqual({ lang: 'yaml', text: 'b: 2\nc: 3' })
    expect(snippetFrom('a: 1', 'values.yaml', 2, 3)).toBeUndefined()
  })

  test('a stored snippet becomes a suggested topic with its code', () => {
    const [snippet] = readSnippets([{ title: 'Install home', source: 'home:README.md', fact: 'Home installs with init.', code: { lang: 'bash', text: 'windsor init home' } }, { title: 'x' }])
    expect(snippet).toBeDefined()
    if (snippet === undefined) return
    const topic = snippetTopic(snippet)
    expect(topic.level).toBe('suggested')
    expect(topic.code?.text).toBe('windsor init home')
    expect(topic.id.startsWith('research-')).toBe(true)
  })

  test('facts merge without a repeat', () => {
    expect(mergeFacts(['a', 'b'], ['b', 'c'], 2)).toEqual(['b', 'c'])
  })
})

describe('the doc as a source', () => {
  const abs = '/work/home/docs/guide.md'

  test('a source that is the doc is the doc', () => {
    expect(isDocSource('home:docs/guide.md', abs)).toBe(true)
    expect(isDocSource('home:./docs/guide.md', abs)).toBe(true)
  })

  test('the same path in another repository is not the doc', () => {
    expect(isDocSource('core:docs/guide.md', abs)).toBe(false)
    expect(isDocSource('home:guide.md', abs)).toBe(false)
    expect(isDocSource('https://example.com/home/docs/guide.md', abs)).toBe(false)
    expect(isDocSource('home', abs)).toBe(false)
  })

  test('a fact from the doc goes', () => {
    const facts = ['The guide lists Keycloak. (home:docs/guide.md)', 'Core installs Keycloak. (core:kustomize/identity/README.md)']
    expect(withoutDocFacts(facts, abs)).toEqual([facts[1]])
  })

  test('a kept draft loses a fact from the doc, and research reads it again', () => {
    const brief = { topics: [] }
    const first = startDraft(abs, brief, LONG, undefined)
    const kept = { ...first, facts: ['The guide lists Keycloak. (home:docs/guide.md)', 'Core installs Keycloak. (core:a.md)'] }
    const next = startDraft(abs, brief, LONG, kept)
    expect(next.facts).toEqual(['Core installs Keycloak. (core:a.md)'])
    expect(next.researched).toEqual([])
    expect(startDraft(abs, brief, LONG, { ...next, researched: ['4fc1908a'] }).researched).toEqual(['4fc1908a'])
  })
})
