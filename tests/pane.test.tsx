import { describe, expect, mock, test } from 'claude-code/testing'
import type { TestBody } from 'claude-code/testing'

import type { Draft, Link, Note } from '../types'
import { SAMPLE, SAMPLE_PATH } from './fixtures/sample'

const SURFACES = ['terminal', 'desktop'] as const

const PANE = {
  plugin: 'writing-coach',
  component: 'Pane',
  requestId: 'writing-coach',
  props: {
    title: 'Writing Coach',
    isFocused: true,
    bodyColumns: 60,
    placement: 'dock',
    scroll: { offset: 0, bodyRows: 20 },
    view: {},
  },
} as const

const draftOf = (body: string, note: Note | null = null, links: Link[] = []): Draft => ({
  path: 'README.md',
  abs: '/work/README.md',
  sections: [{ heading: 'Use', body, kinds: '-'.repeat(body.length) }],
  current: 0,
  generation: 1,
  ack: 0,
  facts: '',
  sources: [],
  mode: note === null ? 'ask' : 'revise',
  note,
  question: null,
  links,
  isFull: false,
})

type Hooks = Parameters<TestBody>[1]

// Stands for the engine under the hooks module: a draft in `$.state`, and
// the store, the files and the environment that a save reaches.
const engine = (on: Hooks, draft: Draft) => {
  on('state.get', () => ({ value: { value: { shape: 'draft-3', value: draft }, version: 1 } }))
  on('store.set', () => ({ value: undefined }))
  on('fs.write', () => ({ value: undefined }))
  on('env.get', () => ({ value: '/home/r' }))
}

type Tree = { type?: string; props?: Record<string, unknown>; children?: unknown[] }

const childrenOf = (node: Tree): unknown[] => {
  const own = node.children ?? (node.props?.children as unknown)
  if (own === undefined || own === null) return []
  return Array.isArray(own) ? own : [own]
}

const shown = (tree: unknown): string => {
  let text = ''
  const walk = (node: unknown) => {
    if (typeof node === 'string' || typeof node === 'number') text += String(node)
    else if (typeof node === 'object' && node !== null) {
      const label = (node as Tree).props?.label
      if (typeof label === 'string') text += label
      childrenOf(node as Tree).forEach(walk)
    }
  }
  walk(tree)
  return text
}

describe('the edit gate', () => {
  for (const surface of SURFACES) {
    test(`typed text is kept and a paste is refused (${surface})`, async ($, on) => {
      engine(on, draftOf(''))
      const ui = await $.ui.mount({ ...PANE, surface })
      await ui.resize({ columns: 50, rows: 10, in: 'editor' })

      for (const key of 'Hi there.') {
        await ui.key({ key: key === ' ' ? 'space' : key })
        await ui.advance(120)
      }
      expect(shown(await ui.drawn({ in: 'editor' }))).toContain('Hi there.')

      await ui.key({ key: ' and a pasted line' })
      await ui.advance(120)
      const afterPaste = shown(await ui.drawn({ in: 'editor' }))
      expect(afterPaste).not.toContain('pasted')

      // A paste that comes as one key event for each character comes
      // faster than a person types.
      for (const key of 'burst') await ui.key({ key })
      await ui.advance(120)
      expect(shown(await ui.drawn({ in: 'editor' }))).not.toContain('burst')
      expect(shown(await ui.drawn({ in: 'editor' }))).not.toContain('bu')

      await ui.unmount()
    })
  }
})

describe('the note', () => {
  const body = 'One is here. Two is here. Three is here. Four is here.'
  const note: Note = {
    id: 'n1',
    from: body.indexOf('Three'),
    to: body.indexOf('Four') - 1,
    text: 'Say what three means here.',
  }

  for (const surface of SURFACES) {
    test(`shows above the text when it comes, and stays while keys come (${surface})`, async ($, on) => {
      engine(on, draftOf(body, note))
      const ui = await $.ui.mount({ ...PANE, surface })
      await ui.resize({ columns: 70, rows: 10, in: 'editor' })
      await ui.advance(20)
      const before = shown(await ui.drawn({ in: 'editor' }))
      expect(before).toContain(note.text)
      expect(before.indexOf(note.text)).toBeLessThan(before.indexOf('One is here.'))

      await ui.key({ key: 'end' })
      for (const key of ' Five') {
        await ui.key({ key: key === ' ' ? 'space' : key })
        await ui.advance(120)
        expect(shown(await ui.drawn({ in: 'editor' }))).toContain(note.text)
      }

      await ui.unmount()
    })
  }
})

describe('the look', () => {
  // Gives true when some Text element in the tree has the prop `name`.
  const hasProp = (tree: unknown, name: string): boolean => {
    const walk = (node: unknown): boolean => {
      if (typeof node !== 'object' || node === null) return false
      const element = node as Tree
      if (element.type === 'Text' && element.props?.[name] === true) return true
      return childrenOf(element).some(walk)
    }
    return walk(tree)
  }

  const body = '## Install\n\nRun the installer. Then open it.'
  const note: Note = { id: 'n1', from: body.indexOf('Run'), to: body.indexOf('.') + 1, text: 'Say which installer.' }

  // Gives true when a Box in the tree is drawn at an absolute place.
  const hasFloat = (tree: unknown): boolean => {
    const walk = (node: unknown): boolean => {
      if (typeof node !== 'object' || node === null) return false
      const element = node as Tree
      if (element.type === 'Box' && element.props?.position === 'absolute') return true
      return childrenOf(element).some(walk)
    }
    return walk(tree)
  }

  test('on the desktop the caret is a thin bar over the text, so the letters do not move', async ($, on) => {
    engine(on, draftOf(body, note))
    const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
    await ui.resize({ columns: 70, rows: 14, in: 'editor' })
    await ui.advance(20)
    const drawn = await ui.drawn({ in: 'editor' })
    expect(hasProp(drawn, 'mono')).toBe(false)
    expect(hasProp(drawn, 'inverse')).toBe(false)
    expect(hasFloat(drawn)).toBe(true)
    expect(shown(drawn)).toContain('Run the installer. Then open it.')
    expect(shown(drawn)).toContain(note.text)
    expect(shown(drawn)).not.toContain('───')
    await ui.unmount()
  })

  test('on the terminal the text is a grid of cells with a block caret', async ($, on) => {
    engine(on, draftOf(body, note))
    const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
    await ui.resize({ columns: 70, rows: 14, in: 'editor' })
    await ui.advance(20)
    const drawn = await ui.drawn({ in: 'editor' })
    expect(hasProp(drawn, 'mono')).toBe(true)
    expect(hasProp(drawn, 'inverse')).toBe(true)
    expect(hasFloat(drawn)).toBe(false)
    expect(shown(drawn)).toContain(note.text)
    await ui.unmount()
  })
})

describe('the pointer', () => {
  for (const surface of SURFACES) {
    test(`a click puts the caret, and a drag or a double click selects (${surface})`, async ($, on) => {
      engine(on, draftOf('One two three.'))
      const ui = await $.ui.mount({ ...PANE, surface })
      await ui.resize({ columns: 50, rows: 10, in: 'editor' })
      await ui.advance(20)
      // Types `text` one key at a time, at a person's speed.
      const type = async (text: string) => {
        for (const key of text) {
          await ui.key({ key: key === ' ' ? 'space' : key })
          await ui.advance(120)
        }
      }

      // The caret goes before "two", and the typed text goes there.
      await ui.pointer({ type: 'down', x: 4, y: 0, button: 'left', in: 'editor' })
      await ui.pointer({ type: 'up', x: 4, y: 0, button: 'left', in: 'editor' })
      await ui.advance(500)
      await type('big ')
      expect(shown(await ui.drawn({ in: 'editor' }))).toContain('One big two three.')

      // A drag over "big " selects it, and a key replaces it.
      await ui.advance(600)
      await ui.pointer({ type: 'down', x: 4, y: 0, button: 'left', in: 'editor' })
      await ui.pointer({ type: 'move', x: 8, y: 0, button: 'left', in: 'editor' })
      await ui.pointer({ type: 'up', x: 8, y: 0, button: 'left', in: 'editor' })
      await ui.advance(500)
      await type('x')
      expect(shown(await ui.drawn({ in: 'editor' }))).toContain('One xtwo three.')

      // A double click selects the word "three.".
      await ui.advance(600)
      await ui.pointer({ type: 'down', x: 10, y: 0, button: 'left', in: 'editor' })
      await ui.pointer({ type: 'up', x: 10, y: 0, button: 'left', in: 'editor' })
      await ui.advance(100)
      await ui.pointer({ type: 'down', x: 10, y: 0, button: 'left', in: 'editor' })
      await ui.pointer({ type: 'up', x: 10, y: 0, button: 'left', in: 'editor' })
      await ui.advance(500)
      await type('y')
      expect(shown(await ui.drawn({ in: 'editor' }))).toContain('One xtwo y')
      expect(shown(await ui.drawn({ in: 'editor' }))).not.toContain('three')

      await ui.unmount()
    })
  }
})

describe('the return key', () => {
  // Gives the text of each row that the editor draws.
  const rowsOf = (tree: unknown): string[] => childrenOf(tree as Tree).map(row => shown(row))

  for (const surface of SURFACES) {
    test(`return at the start of a row that wraps moves the row down (${surface})`, async ($, on) => {
      engine(on, draftOf('This first sentence is long enough that it wraps onto a second row here.'))
      const ui = await $.ui.mount({ ...PANE, surface })
      await ui.resize({ columns: 50, rows: 10, in: 'editor' })
      await ui.advance(20)
      expect(rowsOf(await ui.drawn({ in: 'editor' }))[1]).toStartWith('onto')
      await ui.pointer({ type: 'down', x: 0, y: 1, button: 'left', in: 'editor' })
      await ui.pointer({ type: 'up', x: 0, y: 1, button: 'left', in: 'editor' })
      await ui.advance(200)
      await ui.key({ key: 'return' })
      await ui.advance(200)
      const rows = rowsOf(await ui.drawn({ in: 'editor' }))
      expect(rows[0]).toBe('This first sentence is long enough that it wraps')
      expect(rows[1]?.trim()).toBe('')
      expect(rows[2]).toStartWith('onto')
      await ui.unmount()
    })

    for (const key of [{ key: 'return' }, { key: 'Enter' }, { key: '\r' }, { key: 'j', ctrl: true as const }]) {
      test(`${JSON.stringify(key)} at the start of a line moves the line down (${surface})`, async ($, on) => {
        engine(on, draftOf('One.\nTwo.'))
        const ui = await $.ui.mount({ ...PANE, surface })
        await ui.resize({ columns: 50, rows: 10, in: 'editor' })
        await ui.advance(20)
        await ui.pointer({ type: 'down', x: 0, y: 1, button: 'left', in: 'editor' })
        await ui.pointer({ type: 'up', x: 0, y: 1, button: 'left', in: 'editor' })
        await ui.advance(200)
        await ui.key(key)
        await ui.advance(200)
        const rows = rowsOf(await ui.drawn({ in: 'editor' }))
        expect(rows[0]).toBe('One.')
        expect(rows[1]?.trim()).toBe('')
        expect(rows[2]).toStartWith('Two.')
        await ui.unmount()
      })
    }

    test(`return at the start of the doc moves the first line down (${surface})`, async ($, on) => {
      engine(on, draftOf('One.\nTwo.'))
      const ui = await $.ui.mount({ ...PANE, surface })
      await ui.resize({ columns: 50, rows: 10, in: 'editor' })
      await ui.advance(20)
      await ui.pointer({ type: 'down', x: 0, y: 0, button: 'left', in: 'editor' })
      await ui.pointer({ type: 'up', x: 0, y: 0, button: 'left', in: 'editor' })
      await ui.advance(200)
      await ui.key({ key: 'return' })
      await ui.advance(200)
      const rows = rowsOf(await ui.drawn({ in: 'editor' }))
      expect(rows[0]?.trim()).toBe('')
      expect(rows[1]).toStartWith('One.')
      await ui.unmount()
    })
  }
})

describe('the cmd keys', () => {
  const rowsOf = (tree: unknown): string[] => childrenOf(tree as Tree).map(row => shown(row))

  // Types `text` at the caret, slow enough for the edit gate.
  const typeSlow = async (ui: { key: (e: { key: string }) => Promise<unknown>; advance: (ms: number) => Promise<unknown> }, text: string) => {
    for (const key of text) {
      await ui.key({ key })
      await ui.advance(150)
    }
  }

  test('on the desktop, cmd+left and cmd+up go to the start of the row and of the text', async ($, on) => {
    engine(on, draftOf('One two.\nThree four.'))
    const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
    await ui.resize({ columns: 50, rows: 10, in: 'editor' })
    await ui.advance(20)
    await ui.key({ key: 'left', meta: true })
    await ui.advance(150)
    await typeSlow(ui, 'X')
    expect(rowsOf(await ui.drawn({ in: 'editor' }))[1]).toStartWith('XThree four.')
    await ui.key({ key: 'up', meta: true })
    await ui.advance(150)
    await typeSlow(ui, 'Y')
    expect(rowsOf(await ui.drawn({ in: 'editor' }))[0]).toStartWith('YOne two.')
    await ui.unmount()
  })

  test('on the desktop, cmd+backspace removes to the start of the row', async ($, on) => {
    engine(on, draftOf('One two.\nThree four.'))
    const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
    await ui.resize({ columns: 50, rows: 10, in: 'editor' })
    await ui.advance(20)
    await ui.key({ key: 'backspace', meta: true })
    await ui.advance(150)
    const rows = rowsOf(await ui.drawn({ in: 'editor' }))
    expect(rows[0]).toStartWith('One two.')
    expect(rows[1]?.trim() ?? '').toBe('')
    await ui.unmount()
  })

  test('on the terminal, meta+left goes back one word', async ($, on) => {
    engine(on, draftOf('One two.'))
    const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
    await ui.resize({ columns: 50, rows: 10, in: 'editor' })
    await ui.advance(20)
    await ui.key({ key: 'left', meta: true })
    await ui.advance(150)
    await typeSlow(ui, 'X')
    expect(rowsOf(await ui.drawn({ in: 'editor' }))[0]).toStartWith('One Xtwo.')
    await ui.unmount()
  })
})

describe('the pointer under the note area', () => {
  for (const surface of SURFACES) {
    test(`a click lands on the text below the note area (${surface})`, async ($, on) => {
      const note: Note = { id: 'n1', from: 0, to: 3, text: 'Say more.' }
      engine(on, draftOf('One two three.', note))
      const ui = await $.ui.mount({ ...PANE, surface })
      await ui.resize({ columns: 50, rows: 12, in: 'editor' })
      await ui.advance(20)
      // The note area has four rows and a closing row.
      await ui.pointer({ type: 'down', x: 4, y: 5, button: 'left', in: 'editor' })
      await ui.pointer({ type: 'up', x: 4, y: 5, button: 'left', in: 'editor' })
      // A click on the note area does not move the caret.
      await ui.pointer({ type: 'down', x: 2, y: 1, button: 'left', in: 'editor' })
      await ui.pointer({ type: 'up', x: 2, y: 1, button: 'left', in: 'editor' })
      await ui.advance(500)
      for (const key of 'big ') {
        await ui.key({ key: key === ' ' ? 'space' : key })
        await ui.advance(120)
      }
      expect(shown(await ui.drawn({ in: 'editor' }))).toContain('One big two three.')
      await ui.unmount()
    })
  }
})

describe('the editor keys', () => {
  // Gives true when a Text element with `strikethrough` draws `words`.
  const isStruck = (tree: unknown, words: string): boolean => {
    const walk = (node: unknown): boolean => {
      if (typeof node !== 'object' || node === null) return false
      const element = node as Tree
      if (element.type === 'Text' && element.props?.strikethrough === true && shown(element).includes(words)) return true
      return childrenOf(element).some(walk)
    }
    return walk(tree)
  }

  for (const surface of SURFACES) {
    test(`cmd+z undoes and cmd+shift+z redoes (${surface})`, async ($, on) => {
      engine(on, draftOf(''))
      const ui = await $.ui.mount({ ...PANE, surface })
      await ui.resize({ columns: 50, rows: 10, in: 'editor' })
      for (const key of 'Hi') {
        await ui.key({ key })
        await ui.advance(120)
      }
      await ui.key({ key: 'z', meta: true })
      await ui.advance(120)
      expect(shown(await ui.drawn({ in: 'editor' }))).not.toContain('Hi')
      await ui.key({ key: 'z', meta: true, shift: true })
      await ui.advance(120)
      expect(shown(await ui.drawn({ in: 'editor' }))).toContain('Hi')
      await ui.unmount()
    })

    test(`a fix strikes through the words it replaces, and ctrl+a applies it (${surface})`, async ($, on) => {
      const body = 'The tool is very really fast. '
      const from = body.indexOf('very')
      const note: Note = { id: 'n1', from, to: from + 'very really fast'.length, text: 'Cut a word.', fix: 'fast' }
      engine(on, draftOf(body, note))
      const ui = await $.ui.mount({ ...PANE, surface })
      await ui.setMotionReduced(true)
      await ui.resize({ columns: 70, rows: 10, in: 'editor' })
      await ui.advance(20)
      expect(isStruck(await ui.drawn({ in: 'editor' }), 'very really fast')).toBe(true)
      await ui.key({ key: 'a', ctrl: true })
      await ui.advance(120)
      const drawn = shown(await ui.drawn({ in: 'editor' }))
      expect(drawn).toContain('The tool is fast.')
      expect(drawn).not.toContain('really')
      await ui.unmount()
    })

    test(`tab applies a fix, and cmd+. dismisses a note (${surface})`, async ($, on) => {
      const body = 'The tool is very really fast. '
      const from = body.indexOf('very')
      const note: Note = { id: 'n1', from, to: from + 'very really fast'.length, text: 'Cut a word.', fix: 'fast' }
      engine(on, draftOf(body, note))
      const ui = await $.ui.mount({ ...PANE, surface })
      await ui.setMotionReduced(true)
      await ui.resize({ columns: 70, rows: 10, in: 'editor' })
      await ui.advance(20)
      expect(shown(await ui.drawn({ in: 'editor' }))).toContain(surface === 'terminal' ? 'ctrl+n dismiss' : 'cmd+. dismiss')
      await ui.key({ key: 'tab' })
      await ui.advance(120)
      expect(shown(await ui.drawn({ in: 'editor' }))).toContain('The tool is fast.')
      await ui.unmount()
    })

    test(`ctrl+a opens a line for the answer to the question of a note (${surface})`, async ($, on) => {
      const body = 'It uses Docker, Terraform, and Windsor. Then it runs. '
      const quote = 'Terraform, and Windsor'
      const from = body.indexOf(quote)
      const note: Note = {
        id: 'n1',
        from,
        to: from + quote.length,
        quote,
        text: 'Readers may not know Windsor.',
        ask: 'Where do readers get Windsor?',
      }
      engine(on, draftOf(body, note))
      const ui = await $.ui.mount({ ...PANE, surface })
      await ui.setMotionReduced(true)
      await ui.resize({ columns: 70, rows: 12, in: 'editor' })
      await ui.advance(20)
      expect(shown(await ui.drawn({ in: 'editor' }))).toContain(surface === 'terminal' ? 'ctrl+a answer' : 'tab answer')
      await ui.key({ key: 'a', ctrl: true })
      await ui.advance(120)
      for (const key of 'Get') {
        await ui.key({ key })
        await ui.advance(120)
      }
      const drawn = shown(await ui.drawn({ in: 'editor' }))
      expect(drawn).toContain('Windsor.')
      expect(drawn).toContain('Get')
      expect(drawn.indexOf('Get')).toBeGreaterThan(drawn.indexOf('Windsor.'))
      expect(drawn.indexOf('Get')).toBeLessThan(drawn.indexOf('Then'))
      await ui.unmount()
    })
  }
})

describe('the links', () => {
  const body = 'Run Talos on the box, then check the box again.'
  const link: Link = {
    id: 'l1',
    from: body.indexOf('Talos'),
    to: body.indexOf('Talos') + 'Talos'.length,
    quote: 'Talos',
    url: 'https://www.talos.dev',
  }

  for (const surface of SURFACES) {
    test(`a checked link goes around the name, and one undo takes it away (${surface})`, async ($, on) => {
      engine(on, draftOf(body, null, [link]))
      const ui = await $.ui.mount({ ...PANE, surface })
      await ui.resize({ columns: 70, rows: 10, in: 'editor' })
      await ui.advance(20)
      expect(shown(await ui.drawn({ in: 'editor' }))).toContain('Run [Talos](https://www.talos.dev) on the box')

      await ui.key({ key: 'u', ctrl: true })
      for (let i = 0; i < 5; i++) await ui.advance(100)
      const after = shown(await ui.drawn({ in: 'editor' }))
      expect(after).toContain('Run Talos on the box')
      expect(after).not.toContain('](')
      await ui.unmount()
    })

    test(`a link waits while the caret is on the name (${surface})`, async ($, on) => {
      const text = 'I run Talos'
      engine(on, draftOf(text, null, [{ ...link, from: 6, to: 11 }]))
      const ui = await $.ui.mount({ ...PANE, surface })
      await ui.resize({ columns: 70, rows: 10, in: 'editor' })
      await ui.advance(20)
      expect(shown(await ui.drawn({ in: 'editor' }))).not.toContain('[Talos]')

      await ui.key({ key: 'home' })
      await ui.advance(20)
      expect(shown(await ui.drawn({ in: 'editor' }))).toContain('I run [Talos](https://www.talos.dev)')
      await ui.unmount()
    })
  }
})

describe('write_open', () => {
  // The fake file system: the folders and files that exist, and each
  // symbolic link with the path that it points at.
  const PLACES = ['/', '/work', '/work/docs', `/work/${SAMPLE_PATH}`, '/etc', '/etc/notes.md']
  const LINKS: Record<string, string> = {
    '/work/notes.md': '/etc/notes.md',
    '/work/out': '/etc',
    '/work/alias.md': `/work/${SAMPLE_PATH}`,
  }

  const files = (on: Hooks, opens: unknown[] = [], reads: string[] = []) => {
    on('session.start', (_, e) => ({ cwd: e.cwd }))
    on('command.register', () => ({ value: { command: 'write' } }))
    on('tool.register', () => ({ value: { tool: 'mcp__writing-coach__write_open' } }))
    on('session.cwd', () => ({ value: '/work' }))
    on('session.root', () => ({ value: '/work' }))
    on('env.get', (_, e) => ({ value: e.name === 'HOME' ? '/home/r' : undefined }))
    on('fs.stat', (_, e) => {
      const real = LINKS[e.path] ?? (PLACES.includes(e.path) ? e.path : undefined)
      if (real === undefined) return { deny: `stat ${e.path} failed: ENOENT` }
      return { value: { kind: 'file', size: 0, mtimeMs: 0, isLink: e.path in LINKS, realPath: real } }
    })
    on('fs.exists', (_, e) => ({ value: PLACES.includes(e.path) || e.path in LINKS }))
    on('fs.read', (_, e) => {
      reads.push(e.path)
      return { value: SAMPLE }
    })
    on('store.get', () => ({ value: undefined }))
    on('ui.open', (_, e) => {
      opens.push(e)
      return { value: { isPlaced: true } }
    })
  }

  for (const surface of SURFACES) {
    test(`opens the pane on a file and shows its H2 sections (${surface})`, async ($, on) => {
      files(on)
      await $.session.start({ cwd: '/work', surface, isInteractive: true })
      const called = await $.tool.call({
        tool: 'mcp__writing-coach__write_open',
        path: SAMPLE_PATH,
        facts: 'The pane opens beside the chat.',
      })
      expect(called).toMatchObject({ result: { sections: ['(no heading)', 'Install', 'Use', 'Limits'] } })

      const ui = await $.ui.mount({ ...PANE, surface })
      const tree = shown(await ui.drawn())
      expect(tree).toContain('sample.md')
      expect(tree).toContain('Install')
      expect(tree).toContain('Use')
      expect(tree).toContain('Limits')
      await ui.unmount()
    })
  }

  test('refuses a file outside the working folders', async ($, on) => {
    files(on)
    await $.session.start({ cwd: '/work', surface: 'terminal', isInteractive: true })
    const called = await $.tool.call({
      tool: 'mcp__writing-coach__write_open',
      path: '../etc/notes.md',
    })
    expect(JSON.stringify(called)).toContain('not under a working folder')
  })

  test('refuses a link in a working folder that points outside', async ($, on) => {
    const reads: string[] = []
    files(on, [], reads)
    await $.session.start({ cwd: '/work', surface: 'terminal', isInteractive: true })
    const called = await $.tool.call({ tool: 'mcp__writing-coach__write_open', path: 'notes.md' })
    expect(JSON.stringify(called)).toContain('not under a working folder')
    expect(reads).toEqual([])
  })

  test('refuses a new file in a linked folder that points outside', async ($, on) => {
    files(on)
    await $.session.start({ cwd: '/work', surface: 'terminal', isInteractive: true })
    const called = await $.tool.call({ tool: 'mcp__writing-coach__write_open', path: 'out/new.md' })
    expect(JSON.stringify(called)).toContain('not under a working folder')
  })

  test('opens a link that stays in a working folder and reads the file it points at', async ($, on) => {
    const reads: string[] = []
    files(on, [], reads)
    await $.session.start({ cwd: '/work', surface: 'terminal', isInteractive: true })
    const called = await $.tool.call({ tool: 'mcp__writing-coach__write_open', path: 'alias.md' })
    expect(called).toMatchObject({ result: { sections: ['(no heading)', 'Install', 'Use', 'Limits'] } })
    expect(reads).toEqual([`/work/${SAMPLE_PATH}`])
  })

  test('/write --full seats the pane full', async ($, on) => {
    const opens: unknown[] = []
    files(on, opens)
    await $.session.start({ cwd: '/work', surface: 'terminal', isInteractive: true })
    const run = { origin: { kind: 'composer' as const }, presentation: { isFullscreen: true, columns: 150 } }
    await $.command.run({ ...run, command: 'write', args: `--full ${SAMPLE_PATH}` })
    await $.command.run({ ...run, command: 'write', args: '' })
    expect(opens).toMatchObject([{ placement: 'full' }, {}])
    expect(opens[1]).not.toHaveProperty('placement')
  })

  test('the link check gives the editor only links that answer', async ($, on) => {
    files(on)
    on('store.set', () => ({ value: undefined }))
    on('fs.write', () => ({ value: undefined }))
    on('fs.list', () => ({ value: [] }))
    on('session.model', () => ({ value: 'the-session-model' }))
    const fetched: string[] = []
    on('http.fetch', (_, e) => {
      fetched.push(e.url)
      const ok = e.url === 'https://example.com/short'
      return { value: { status: ok ? 200 : 404, ok, headers: {}, text: '' } }
    })
    on('model.complete', (_, e) => {
      const isLinks = e.system?.includes('You add links') === true
      const text = isLinks
        ? JSON.stringify({
            links: [
              { text: 'short file', url: 'https://example.com/short' },
              { text: 'tests', url: 'https://example.com/gone' },
              { text: 'Sample', url: 'https://example.com/short' },
            ],
          })
        : '{"answered": false}'
      const usage = { input_tokens: 1, output_tokens: 1, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 }
      return { value: { isAnswered: true as const, text, usage } }
    })
    const clock = mock.clock(on)
    await $.session.start({ cwd: '/work', surface: 'terminal', isInteractive: true })
    await $.tool.call({ tool: 'mcp__writing-coach__write_open', path: SAMPLE_PATH })
    await clock.advance(300)
    // The heading line takes no link, so the check does not fetch it.
    expect(fetched.sort()).toEqual(['https://example.com/gone', 'https://example.com/short'])

    const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
    await ui.resize({ columns: 70, rows: 10, in: 'editor' })
    await ui.advance(20)
    const text = shown(await ui.drawn({ in: 'editor' }))
    expect(text).toContain('A [short file](https://example.com/short) for the tests.')
    expect(text).not.toContain('[tests]')
    await ui.unmount()
  })

  test('/write --trace writes each check to the trace file', async ($, on) => {
    files(on)
    on('store.set', () => ({ value: undefined }))
    const writes: { path: string; text: string }[] = []
    on('fs.write', (_, e) => {
      writes.push({ path: e.path, text: e.text })
      return { value: undefined }
    })
    on('session.model', () => ({ value: 'the-session-model' }))
    on('model.complete', () => {
      const usage = { input_tokens: 1, output_tokens: 1, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 }
      return { value: { isAnswered: true as const, text: '{"answered": true, "question": "Who reads it?"}', usage } }
    })
    const clock = mock.clock(on)
    await $.session.start({ cwd: '/work', surface: 'terminal', isInteractive: true })
    const reply = await $.command.run({
      origin: { kind: 'composer' as const },
      presentation: { isFullscreen: true, columns: 150 },
      command: 'write',
      args: `--trace ${SAMPLE_PATH}`,
    })
    expect(reply).toMatchObject({ text: expect.stringContaining('writing-coach/trace.json') })
    await clock.advance(300)
    const trace = writes.filter(one => one.path === '/home/r/writing-coach/trace.json').at(-1)
    expect(trace?.text).toContain('trace on: /write --trace')
    expect(trace?.text).toContain('check: ask mode')
    expect(trace?.text).toContain('check: shows question \\"Who reads it?\\"')
  })

  test('the coach asks questions first, and gives notes after the mode key', async ($, on) => {
    files(on)
    on('store.set', () => ({ value: undefined }))
    on('fs.write', () => ({ value: undefined }))
    const clock = mock.clock(on)
    const asked: { model: string; prompt: string; isAsk: boolean }[] = []
    const questions = ['Who reads this file?', 'What does the reader do first?']
    on('session.model', () => ({ value: 'the-session-model' }))
    on('model.complete', (_, e) => {
      if (e.system?.includes('You add links') === true) {
        const usage = { input_tokens: 1, output_tokens: 1, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 }
        return { value: { isAnswered: true as const, text: '{"links": []}', usage } }
      }
      const isAsk = e.system?.includes('You interview them') ?? false
      asked.push({ model: e.model, prompt: e.prompt, isAsk })
      const isWaiting = e.prompt.includes('Current question: Who reads this file?')
      const given = asked.filter(one => one.isAsk && !one.prompt.includes('Current question: Who')).length
      const answer = !isAsk
        ? { note: { quote: 'short file', text: 'Say what the file is for.' } }
        : isWaiting
          ? { answered: false }
          : { answered: true, question: questions[given - 1] ?? null }
      const usage = { input_tokens: 1, output_tokens: 1, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 }
      return { value: { isAnswered: true as const, text: JSON.stringify(answer), usage } }
    })
    await $.session.start({ cwd: '/work', surface: 'terminal', isInteractive: true })
    await $.tool.call({ tool: 'mcp__writing-coach__write_open', path: SAMPLE_PATH })
    expect(asked).toEqual([])

    await clock.advance(300)
    expect(asked).toHaveLength(1)
    expect(asked[0]).toMatchObject({ model: 'the-session-model', isAsk: true })
    expect(asked[0]?.prompt).toContain('A short file for the tests.')

    const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
    await ui.resize({ columns: 60, rows: 10, in: 'editor' })
    for (let i = 0; i < 4; i++) await ui.advance(150)
    expect(shown(await ui.drawn())).toContain('Who reads this file?')
    expect(shown(await ui.drawn({ in: 'editor' }))).not.toContain('Who reads this file?')

    // Runs the editor and the hooks module for `ms`.
    const settle = async (ms = 1000) => {
      for (let i = 0; i < ms / 100; i++) {
        await ui.advance(100)
        await clock.advance(100)
      }
    }

    // An edit that does not answer the question keeps it.
    await ui.key({ key: 'x' })
    await settle(5000)
    expect(asked).toHaveLength(2)
    expect(asked[1]?.prompt).toContain('Current question: Who reads this file?')
    expect(shown(await ui.drawn())).toContain('Who reads this file?')

    // The dismiss key with no note skips the question.
    await ui.key({ key: 'n', ctrl: true })
    await settle()
    expect(asked).toHaveLength(3)
    expect(asked[2]?.prompt).toContain('Current question: (none)')
    expect(shown(await ui.drawn())).toContain('What does the reader do first?')

    // The mode key changes to notes.
    await ui.key({ key: 'r', ctrl: true })
    await settle()
    expect(asked).toHaveLength(4)
    expect(asked[3]?.isAsk).toBe(false)
    expect(shown(await ui.drawn())).not.toContain('What does the reader do first?')
    expect(shown(await ui.drawn({ in: 'editor' }))).toContain('Say what the file is for.')
    await ui.unmount()
  })

  test('on the desktop, the Skip, Notes and section buttons change the coach', async ($, on) => {
    files(on)
    on('store.set', () => ({ value: undefined }))
    on('fs.write', () => ({ value: undefined }))
    const clock = mock.clock(on)
    const asked: { prompt: string; isAsk: boolean }[] = []
    on('session.model', () => ({ value: 'the-session-model' }))
    on('model.complete', (_, e) => {
      const usage = { input_tokens: 1, output_tokens: 1, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 }
      if (e.system?.includes('You add links') === true) {
        return { value: { isAnswered: true as const, text: '{"links": []}', usage } }
      }
      const isAsk = e.system?.includes('You interview them') ?? false
      asked.push({ prompt: e.prompt, isAsk })
      const answer = isAsk ? { answered: true, question: `Question ${asked.length}?` } : { note: null }
      return { value: { isAnswered: true as const, text: JSON.stringify(answer), usage } }
    })
    await $.session.start({ cwd: '/work', surface: 'desktop', isInteractive: true })
    await $.tool.call({ tool: 'mcp__writing-coach__write_open', path: SAMPLE_PATH })
    const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
    const settle = async (ms = 1000) => {
      for (let i = 0; i < ms / 100; i++) {
        await ui.advance(100)
        await clock.advance(100)
      }
    }
    await settle()
    expect(shown(await ui.drawn())).toContain('Question 1?')

    await ui.press({ key: 'skip' })
    await settle()
    expect(asked.at(-1)?.prompt).toContain('Current question: (none)')
    expect(shown(await ui.drawn())).toContain('Question 2?')

    await ui.press({ key: 'notes' })
    await settle()
    expect(asked.at(-1)?.isAsk).toBe(false)
    expect(shown(await ui.drawn())).not.toContain('Question 2?')
    await ui.unmount()
  })

  test('opens a file that does not exist as one empty section', async ($, on) => {
    files(on)
    await $.session.start({ cwd: '/work', surface: 'terminal', isInteractive: true })
    const called = await $.tool.call({
      tool: 'mcp__writing-coach__write_open',
      path: 'docs/new.md',
    })
    expect(called).toMatchObject({ result: { isNew: true, sections: ['(no heading)'] } })
  })
})

describe('the editor height', () => {
  const lines = Array.from({ length: 12 }, (_, i) => `Line ${i + 1} is here.`)
  const body = lines.join('\n')

  test('on the desktop it draws every line and the pane scrolls', async ($, on) => {
    engine(on, draftOf(body))
    const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
    await ui.resize({ columns: 50, rows: 1, in: 'editor' })
    const tree = shown(await ui.drawn({ in: 'editor' }))
    expect(tree).toContain('Line 1 is here.')
    expect(tree).toContain('Line 12 is here.')
    await ui.unmount()
  })

  test('on the terminal it draws only the rows that fit', async ($, on) => {
    engine(on, draftOf(body))
    const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
    await ui.resize({ columns: 50, rows: 4, in: 'editor' })
    const tree = shown(await ui.drawn({ in: 'editor' }))
    expect(tree.includes('Line 1 is here.') && tree.includes('Line 12 is here.')).toBe(false)
    await ui.unmount()
  })
})

describe('the pane on the terminal', () => {
  const CLICK = 'Click the text to write in it.'
  const LAYOUT = 'The editor needs the fullscreen layout.'

  test('asks for a click in a docked pane of the fullscreen layout', async ($, on) => {
    engine(on, draftOf('One is here.'))
    const viewport = { columns: 150, rows: 45, isFullscreen: true }
    const ui = await $.ui.mount({ ...PANE, surface: 'terminal', viewport })
    const tree = shown(await ui.drawn())
    expect(tree).toContain(CLICK)
    expect(tree).not.toContain(LAYOUT)
    await ui.unmount()
  })

  test('does not ask for a click in a pane seated full', async ($, on) => {
    engine(on, draftOf('One is here.'))
    const viewport = { columns: 150, rows: 45, isFullscreen: true }
    const props = { ...PANE.props, placement: 'full' as const }
    const ui = await $.ui.mount({ ...PANE, props, surface: 'terminal', viewport })
    expect(shown(await ui.drawn())).not.toContain(CLICK)
    await ui.unmount()
  })

  test('on the main screen shows the text and asks for the fullscreen layout', async ($, on) => {
    engine(on, draftOf('One is here.'))
    const viewport = { columns: 150, rows: 45, isFullscreen: false }
    const ui = await $.ui.mount({ ...PANE, surface: 'terminal', viewport })
    const tree = shown(await ui.drawn())
    expect(tree).toContain('One is here.')
    expect(tree).toContain(LAYOUT)
    expect(tree).toContain('CLAUDE_CODE_NO_FLICKER=1')
    expect(tree).not.toContain(CLICK)
    await ui.unmount()
  })
})
