// The live preview: the editor shows headings, bold, italics, inline code,
// links, lists, quotes, code blocks and Mermaid diagrams as formatted text.
// It is display only. It reads the syntax tree and puts decorations on the
// text; no decoration, widget, or click changes the document. A mark of the
// markdown (`##`, `**`, a backtick, the URL of a link) is hidden on each
// line except the lines of the selection. A closed `mermaid` fence is a
// diagram while the selection is outside it.

import { ensureSyntaxTree, syntaxTree } from '@codemirror/language'
import { EditorState, StateEffect, StateField, type Range, type TransactionSpec } from '@codemirror/state'
import { Decoration, EditorView, WidgetType, type DecorationSet } from '@codemirror/view'
import { highlightCode } from '@lezer/highlight'
import type { SyntaxNode } from '@lezer/common'

import { diagramFor, type Outcome, type Palette, type Theme } from './diagram'
import { codeColors, languageFor } from './languages'

// ---- the theme: the diagrams follow the light or dark palette ------------

export const setTheme = StateEffect.define<Theme>()

export const themeField = StateField.define<Theme>({
  create: () => 'light',
  update(theme, tr) {
    for (const effect of tr.effects) if (effect.is(setTheme)) return effect.value
    return theme
  },
})

// Reads the page colors for the diagrams. It needs the DOM.
export const paletteOf = (): Palette => {
  const style = getComputedStyle(document.documentElement)
  const read = (name: string, fallback: string): string => style.getPropertyValue(name).trim() || fallback
  return {
    bg: read('--bg', '#ffffff'),
    surface: read('--surface', '#f2efe9'),
    text: read('--text', '#000000'),
    muted: read('--muted', '#666666'),
    line: read('--line', '#cccccc'),
    accent: read('--accent', '#a85f17'),
    font: read('--ui', 'sans-serif'),
  }
}

// ---- the widgets ---------------------------------------------------------

const el = (tag: string, className: string, text?: string): HTMLElement => {
  const node = document.createElement(tag)
  node.className = className
  if (text !== undefined) node.textContent = text
  return node
}

// Fills `box` with the diagram, or with the source and a short error.
const showOutcome = (box: HTMLElement, source: string, outcome: Outcome): void => {
  box.replaceChildren()
  if (outcome.isOk) {
    box.className = 'wc-diagram'
    // Mermaid returns SVG that it has sanitized at the strict level.
    box.innerHTML = outcome.svg
    return
  }
  box.className = 'wc-diagram wc-diagram-error'
  const code = el('pre', 'wc-diagram-source')
  code.textContent = source
  box.append(code, el('div', 'wc-diagram-message', `This diagram did not render. ${outcome.error}`))
}

// Builds the box for a diagram, and fills it when the render is done.
export const diagramBox = (source: string, theme: Theme, after?: () => void): HTMLElement => {
  const box = el('div', 'wc-diagram wc-diagram-wait', 'Drawing the diagram...')
  void diagramFor(source, theme, paletteOf()).then(outcome => {
    showOutcome(box, source, outcome)
    after?.()
  })
  return box
}

// Where the selection goes when the person clicks a diagram. It changes no text.
export const revealSpec = (at: number): TransactionSpec => ({ selection: { anchor: at }, scrollIntoView: true })

class DiagramWidget extends WidgetType {
  constructor(
    readonly source: string,
    readonly theme: Theme,
  ) {
    super()
  }

  eq(other: DiagramWidget): boolean {
    return other.source === this.source && other.theme === this.theme
  }

  get estimatedHeight(): number {
    return 180
  }

  toDOM(view: EditorView): HTMLElement {
    const box = diagramBox(this.source, this.theme, () => view.requestMeasure())
    box.title = 'Click to edit the diagram'
    box.addEventListener('mousedown', event => {
      event.preventDefault()
      view.dispatch(revealSpec(view.posAtDOM(box)))
      view.focus()
    })
    return box
  }

  ignoreEvent(): boolean {
    return true
  }
}

class BulletWidget extends WidgetType {
  eq(): boolean {
    return true
  }
  toDOM(): HTMLElement {
    return el('span', 'wc-bullet', '•')
  }
}

class CheckWidget extends WidgetType {
  constructor(readonly isDone: boolean) {
    super()
  }
  eq(other: CheckWidget): boolean {
    return other.isDone === this.isDone
  }
  toDOM(): HTMLElement {
    return el('span', this.isDone ? 'wc-check wc-check-done' : 'wc-check', this.isDone ? '☑' : '☐')
  }
}

// ---- the ghost block, in the same format as the text ---------------------

export type GhostPart =
  | { kind: 'heading'; level: number; text: string }
  | { kind: 'code'; lang: string; text: string }
  | { kind: 'mermaid'; text: string }
  | { kind: 'text'; text: string }

// Splits the text of a ghost block into headings, fenced blocks and plain text.
export const ghostParts = (text: string): GhostPart[] => {
  const parts: GhostPart[] = []
  const lines = text.replace(/^\n+/, '').replace(/\n+$/, '').split('\n')
  let at = 0
  while (at < lines.length) {
    const line = lines[at] ?? ''
    const fence = /^(`{3,}|~{3,})\s*([^\s`]*)/.exec(line)
    if (fence !== null) {
      const body: string[] = []
      at += 1
      while (at < lines.length && !(lines[at] ?? '').startsWith(fence[1] ?? '```')) {
        body.push(lines[at] ?? '')
        at += 1
      }
      at += 1
      const lang = (fence[2] ?? '').toLowerCase()
      parts.push(lang === 'mermaid' ? { kind: 'mermaid', text: body.join('\n') } : { kind: 'code', lang, text: body.join('\n') })
      continue
    }
    const heading = /^(#{1,6})\s+(.*)$/.exec(line)
    if (heading !== null) parts.push({ kind: 'heading', level: (heading[1] ?? '#').length, text: heading[2] ?? '' })
    else if (line.trim() !== '') parts.push({ kind: 'text', text: line })
    at += 1
  }
  return parts
}

// Colors `code` with the language of the fence, into `into`.
export const colorCode = (into: HTMLElement, code: string, lang: string): void => {
  const language = languageFor(lang)
  if (language === undefined) {
    into.textContent = code
    return
  }
  const tree = language.parser.parse(code)
  highlightCode(
    code,
    tree,
    codeColors,
    (piece, classes) => {
      if (classes === '') into.append(document.createTextNode(piece))
      else {
        const span = el('span', classes)
        span.textContent = piece
        into.append(span)
      }
    },
    () => into.append(document.createTextNode('\n')),
  )
}

// Builds the formatted form of the text of a ghost block.
export const ghostDom = (text: string, theme: Theme, after?: () => void): HTMLElement => {
  const root = el('div', 'wc-ghost-body')
  for (const part of ghostParts(text)) {
    if (part.kind === 'heading') root.append(el('div', `wc-h${part.level}`, part.text))
    else if (part.kind === 'text') root.append(el('div', 'wc-ghost-text', part.text))
    else if (part.kind === 'mermaid') root.append(diagramBox(part.text, theme, after))
    else {
      const pre = el('pre', 'wc-codeblock-ghost')
      colorCode(pre, part.text, part.lang)
      root.append(pre)
    }
  }
  return root
}

// ---- the decorations -----------------------------------------------------

type Piece = { from: number; to: number; deco: Decoration }

const hide = Decoration.replace({ wcKind: 'hidden' })
const shown = Decoration.mark({ class: 'wc-mark', wcKind: 'shown' })

const line = (classes: string) => Decoration.line({ class: classes, wcKind: 'line' })

// The numbers of the lines that the selection touches.
const caretLines = (state: EditorState): Set<number> => {
  const lines = new Set<number>()
  for (const range of state.selection.ranges) {
    const first = state.doc.lineAt(range.from).number
    const last = state.doc.lineAt(range.to).number
    for (let number = first; number <= last; number += 1) lines.add(number)
  }
  return lines
}

const childrenOf = (node: SyntaxNode): SyntaxNode[] => {
  const found: SyntaxNode[] = []
  for (let child = node.firstChild; child !== null; child = child.nextSibling) found.push(child)
  return found
}

// A diagram that the draft holds: a closed `mermaid` fence at the top level.
export type DiagramBlock = { from: number; to: number; source: string; firstLine: number; lastLine: number }

const diagramOf = (state: EditorState, node: SyntaxNode): DiagramBlock | undefined => {
  if (node.parent?.name !== 'Document') return undefined
  const kids = childrenOf(node)
  const info = kids.find(one => one.name === 'CodeInfo')
  if (info === undefined || state.doc.sliceString(info.from, info.to).trim().toLowerCase() !== 'mermaid') return undefined
  if (kids.filter(one => one.name === 'CodeMark').length < 2) return undefined
  const text = kids.find(one => one.name === 'CodeText')
  const first = state.doc.lineAt(node.from)
  const last = state.doc.lineAt(node.to)
  return {
    from: first.from,
    to: last.to,
    source: text === undefined ? '' : state.doc.sliceString(text.from, text.to),
    firstLine: first.number,
    lastLine: last.number,
  }
}

// Gives the diagrams that the draft holds.
export const diagramsOf = (state: EditorState): DiagramBlock[] => {
  const found: DiagramBlock[] = []
  const tree = ensureSyntaxTree(state, state.doc.length, 50) ?? syntaxTree(state)
  tree.iterate({
    enter: node => {
      if (node.name !== 'FencedCode') return undefined
      const block = diagramOf(state, node.node)
      if (block !== undefined) found.push(block)
      return false
    },
  })
  return found
}

const build = (state: EditorState): DecorationSet => {
  const pieces: Piece[] = []
  const doc = state.doc
  const active = caretLines(state)
  const theme = state.field(themeField)
  const isShown = (at: number): boolean => active.has(doc.lineAt(at).number)
  const classesOf = new Map<number, string[]>()
  const addLine = (number: number, classes: string): void => {
    classesOf.set(number, [...(classesOf.get(number) ?? []), classes])
  }
  const addLines = (from: number, to: number, classes: string): void => {
    for (let number = doc.lineAt(from).number; number <= doc.lineAt(to).number; number += 1) addLine(number, classes)
  }
  const range = (from: number, to: number, deco: Decoration): void => {
    if (to > from) pieces.push({ from, to, deco })
  }
  // A mark of the markdown: hidden, or muted on the lines of the selection.
  const mark = (from: number, to: number): void => range(from, to, isShown(from) ? shown : hide)
  const space = (to: number): number => (doc.sliceString(to, to + 1) === ' ' ? to + 1 : to)

  const skipped: DiagramBlock[] = []
  for (const block of diagramsOf(state)) {
    const isOpen = [...active].some(number => number >= block.firstLine && number <= block.lastLine)
    if (isOpen) continue
    skipped.push(block)
    pieces.push({ from: block.from, to: block.to, deco: Decoration.replace({ widget: new DiagramWidget(block.source, theme), block: true, wcKind: 'diagram' }) })
  }
  const isInDiagram = (at: number): boolean => skipped.some(block => at >= block.from && at <= block.to)

  const tree = ensureSyntaxTree(state, doc.length, 50) ?? syntaxTree(state)
  tree.iterate({
    enter: ref => {
      if (isInDiagram(ref.from)) return false
      const node = ref.node
      const name = ref.name
      const heading = /^ATXHeading([1-6])$/.exec(name)
      if (heading !== null) {
        addLine(doc.lineAt(ref.from).number, `wc-h${heading[1]}`)
        const marks = childrenOf(node).filter(one => one.name === 'HeaderMark')
        marks.forEach((one, index) => {
          if (index === 0) mark(one.from, space(one.to))
          else mark(doc.sliceString(one.from - 1, one.from) === ' ' ? one.from - 1 : one.from, one.to)
        })
        return undefined
      }
      const setext = /^SetextHeading([12])$/.exec(name)
      if (setext !== null) {
        addLine(doc.lineAt(ref.from).number, `wc-h${setext[1]}`)
        addLine(doc.lineAt(ref.to).number, 'wc-setext-mark')
        return undefined
      }
      switch (name) {
        case 'Emphasis':
          range(ref.from, ref.to, Decoration.mark({ class: 'wc-em' }))
          break
        case 'StrongEmphasis':
          range(ref.from, ref.to, Decoration.mark({ class: 'wc-strong' }))
          break
        case 'Strikethrough':
          range(ref.from, ref.to, Decoration.mark({ class: 'wc-strike' }))
          break
        case 'EmphasisMark':
        case 'StrikethroughMark':
          mark(ref.from, ref.to)
          break
        case 'InlineCode':
          range(ref.from, ref.to, Decoration.mark({ class: 'wc-inline-code' }))
          break
        case 'CodeMark':
          if (node.parent?.name === 'InlineCode') mark(ref.from, ref.to)
          break
        case 'Link': {
          const kids = childrenOf(node)
          const marks = kids.filter(one => one.name === 'LinkMark')
          const hasTarget = kids.some(one => one.name === 'URL' || one.name === 'LinkLabel')
          const open = marks[0]
          const close = marks[1]
          if (!hasTarget || open === undefined || close === undefined) break
          range(open.to, close.from, Decoration.mark({ class: 'wc-link' }))
          mark(open.from, open.to)
          mark(close.from, ref.to)
          break
        }
        case 'Autolink':
          range(ref.from, ref.to, Decoration.mark({ class: 'wc-link' }))
          for (const one of childrenOf(node)) if (one.name === 'LinkMark') mark(one.from, one.to)
          return false
        case 'URL':
          if (node.parent?.name === 'Paragraph' || node.parent?.name === 'Document') range(ref.from, ref.to, Decoration.mark({ class: 'wc-link' }))
          break
        case 'ListMark':
          if (node.parent?.parent?.name === 'BulletList') {
            if (isShown(ref.from)) range(ref.from, ref.to, shown)
            else if (node.nextSibling?.name === 'Task') range(ref.from, ref.to, hide)
            else range(ref.from, ref.to, Decoration.replace({ widget: new BulletWidget(), wcKind: 'bullet' }))
          } else range(ref.from, ref.to, Decoration.mark({ class: 'wc-list-number' }))
          break
        case 'TaskMarker': {
          const isDone = /x/i.test(doc.sliceString(ref.from, ref.to))
          if (isShown(ref.from)) range(ref.from, ref.to, shown)
          else range(ref.from, ref.to, Decoration.replace({ widget: new CheckWidget(isDone), wcKind: 'check' }))
          break
        }
        case 'Blockquote':
          addLines(ref.from, ref.to, 'wc-quote')
          break
        case 'QuoteMark':
          mark(ref.from, space(ref.to))
          break
        case 'HorizontalRule':
          addLine(doc.lineAt(ref.from).number, 'wc-hr')
          mark(ref.from, ref.to)
          break
        case 'FencedCode': {
          const first = doc.lineAt(ref.from).number
          const last = doc.lineAt(ref.to).number
          const closed = childrenOf(node).filter(one => one.name === 'CodeMark').length >= 2
          for (let number = first; number <= last; number += 1) {
            const isFence = number === first || (closed && number === last)
            addLine(number, isFence ? 'wc-codeblock wc-fence' : 'wc-codeblock')
          }
          break
        }
        case 'CodeBlock':
          addLines(ref.from, ref.to, 'wc-codeblock')
          break
        default:
          break
      }
      return undefined
    },
  })

  for (const [number, classes] of classesOf) {
    const at = doc.line(number).from
    if (!isInDiagram(at)) pieces.push({ from: at, to: at, deco: line(classes.join(' ')) })
  }
  const ranges: Range<Decoration>[] = pieces.map(one => one.deco.range(one.from, one.to))
  return Decoration.set(ranges, true)
}

export const previewField = StateField.define<DecorationSet>({
  create: state => build(state),
  update(old, tr) {
    const treeChanged = syntaxTree(tr.state) !== syntaxTree(tr.startState)
    if (tr.docChanged || tr.selection !== undefined || tr.effects.length > 0 || treeChanged) return build(tr.state)
    return old
  },
  provide: field => EditorView.decorations.from(field),
})

// Lists what the preview does, for a test: each decoration with its kind and
// the text of its range.
export const describePreview = (state: EditorState): { kind: string; from: number; to: number; text: string; classes: string }[] => {
  const found: { kind: string; from: number; to: number; text: string; classes: string }[] = []
  const cursor = state.field(previewField).iter()
  while (cursor.value !== null) {
    const spec = cursor.value.spec as { wcKind?: string; class?: string }
    found.push({
      kind: spec.wcKind ?? 'mark',
      from: cursor.from,
      to: cursor.to,
      text: state.doc.sliceString(cursor.from, cursor.to),
      classes: spec.class ?? '',
    })
    cursor.next()
  }
  return found
}

export const preview = [themeField, previewField]
