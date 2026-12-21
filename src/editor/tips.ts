// The tooltip of the marks. One tooltip lists each mark under the caret, the
// selection, or the mouse: a spelling flag, a grammar flag, a note, and a
// link suggestion. At most one tooltip is open: the one at the mouse hides
// the one at the caret. The Tab key presses the one action that the open
// tooltip marks with the Tab badge. A tooltip gives no replacement words except the fixes
// of the local checkers, and the text of a rephrase that a note carries.

import { forEachDiagnostic } from '@codemirror/lint'
import { EditorState, StateEffect, StateField, type Extension } from '@codemirror/state'
import { closeHoverTooltips, EditorView, hoverTooltip, showTooltip, ViewPlugin, type Tooltip } from '@codemirror/view'

import {
  dismissLinkEffect,
  isLinkShown,
  markLinkShown,
  dismissNoteEffect,
  linkSpec,
  linksField,
  lookOfNote,
  notesField,
  refreshId,
  refreshSpec,
  rephraseId,
  rephraseSpec,
  selectGhost,
  type Look,
} from './core'

export const ADD_WORD_LABEL = 'Add to word list'

export type TipAction = { label: string; run: (view: EditorView) => void; isPrimary: boolean }

export type TipItem = {
  id: string
  look: Look
  title: string
  text: string
  url?: string
  from: number
  to: number
  actions: TipAction[]
}

const LOOK_ORDER: Look[] = ['error', 'suggest', 'check', 'note']

const touches = (state: EditorState, from: number, to: number): boolean => {
  const { from: a, to: b, head } = state.selection.main
  return (head >= from && head <= to) || (a !== b && a < to && b > from)
}

// Gives every mark that covers `pos`, the most urgent first.
const itemsWhere = (state: EditorState, isHit: (from: number, to: number) => boolean): TipItem[] => {
  const items: TipItem[] = []
  forEachDiagnostic(state, (diagnostic, from, to) => {
    if (!isHit(from, to)) return
    const isGrammar = diagnostic.markClass === 'cm-grammar'
    items.push({
      id: `${isGrammar ? 'grammar' : 'spell'}:${from}:${to}`,
      look: 'error',
      title: isGrammar ? 'Grammar' : 'Spelling',
      text: diagnostic.message,
      from,
      to,
      actions: (diagnostic.actions ?? []).map((action, index) => ({
        label: action.name,
        run: view => action.apply(view, from, to),
        isPrimary: index === 0 && action.name !== ADD_WORD_LABEL,
      })),
    })
  })
  for (const link of state.field(linksField)) {
    if (!isHit(link.from, link.to)) continue
    items.push({
      id: `link:${link.id}`,
      look: 'suggest',
      title: 'Link',
      text: `Link "${state.sliceDoc(link.from, link.to)}" to`,
      url: link.url,
      from: link.from,
      to: link.to,
      actions: [
        { label: 'Add link', run: view => view.dispatch(linkSpec(link)), isPrimary: true },
        { label: 'Dismiss', run: view => view.dispatch({ effects: dismissLinkEffect.of(link.id) }), isPrimary: false },
      ],
    })
  }
  for (const note of state.field(notesField)) {
    if (note.qTo <= note.qFrom || !isHit(note.qFrom, note.qTo)) continue
    const look = lookOfNote(note)
    const actions: TipAction[] = []
    if (note.rephrase !== undefined) {
      const spec = rephraseSpec(note)
      if (spec !== undefined) actions.push({ label: 'Use rephrase', run: view => view.dispatch(spec), isPrimary: true })
      actions.push({
        label: 'Show',
        run: view => view.dispatch({ effects: selectGhost.of(rephraseId(note.id)), selection: { anchor: note.to }, scrollIntoView: true }),
        isPrimary: false,
      })
    }
    if (note.refresh !== undefined) {
      const spec = refreshSpec(note)
      if (spec !== undefined) actions.push({ label: 'Use new block', run: view => view.dispatch(spec), isPrimary: true })
      actions.push({
        label: 'Show',
        run: view => view.dispatch({ effects: selectGhost.of(refreshId(note.id)), selection: { anchor: note.to }, scrollIntoView: true }),
        isPrimary: false,
      })
    }
    actions.push({ label: 'Dismiss', run: view => view.dispatch({ effects: dismissNoteEffect.of(note.id) }), isPrimary: false })
    items.push({
      id: `note:${note.id}`,
      look,
      title: look === 'check' ? 'Check' : look === 'suggest' ? 'Rephrase' : 'Note',
      text: note.text,
      from: note.qFrom,
      to: note.qTo,
      actions,
    })
  }
  return items.sort((a, b) => LOOK_ORDER.indexOf(a.look) - LOOK_ORDER.indexOf(b.look))
}

// The marks that the caret is in or that the selection covers.
export const tipsAtCaret = (state: EditorState): TipItem[] => itemsWhere(state, (from, to) => touches(state, from, to))

// The marks under the mouse at `pos`, for the side of the character.
export const tipsAtPoint = (state: EditorState, pos: number, side: -1 | 1): TipItem[] =>
  itemsWhere(state, (from, to) => pos >= from && pos <= to && (pos > from || side > 0) && (pos < to || side < 0))

// The one action that the Tab key presses: the first main action of the
// marks at the caret.
export const tabTarget = (items: TipItem[]): TipAction | undefined => {
  for (const item of items) {
    const action = item.actions.find(one => one.isPrimary)
    if (action !== undefined) return action
  }
  return undefined
}

// A link item counts only while its tooltip is open, so the person has seen
// the URL before Tab applies the link.
const linkId = (item: TipItem): string | undefined => (item.id.startsWith('link:') ? item.id.slice(5) : undefined)

// Where the mouse tooltip is open, if it is.
type Hovered = { pos: number; side: -1 | 1 }

export const setHovered = StateEffect.define<Hovered | null>()

export const hovered = StateField.define<Hovered | null>({
  create: () => null,
  update: (prev, tr) => {
    for (const effect of tr.effects) if (effect.is(setHovered)) return effect.value
    return prev
  },
})

// The marks of the tooltip that is open: the one at the mouse when it is
// open, and the one at the caret if not.
const openTips = (state: EditorState): TipItem[] => {
  const at = state.field(hovered, false) ?? null
  return at === null ? tipsAtCaret(state) : tipsAtPoint(state, at.pos, at.side)
}

export const tabAction = (view: EditorView): boolean => {
  const items = openTips(view.state).filter(item => {
    const id = linkId(item)
    return id === undefined || isLinkShown(id)
  })
  const action = tabTarget(items)
  if (action === undefined) return false
  action.run(view)
  return true
}

const tipDom = (view: EditorView, items: TipItem[]): HTMLElement => {
  const dom = document.createElement('div')
  dom.className = 'tip'
  const target = tabTarget(items)
  for (const item of items) {
    const box = document.createElement('div')
    box.className = `tip-item tip-${item.look}`
    const title = document.createElement('div')
    title.className = 'tip-title'
    title.textContent = item.title
    const text = document.createElement('div')
    text.className = 'tip-text'
    text.textContent = item.text
    box.append(title, text)
    if (item.url !== undefined) {
      const url = document.createElement('div')
      url.className = 'tip-url'
      url.textContent = item.url
      box.append(url)
    }
    const row = document.createElement('div')
    row.className = 'tip-actions'
    for (const action of item.actions) {
      const button = document.createElement('button')
      button.type = 'button'
      button.className = 'tip-btn'
      button.textContent = action.label
      if (action === target) {
        const key = document.createElement('kbd')
        key.textContent = 'Tab'
        button.append(key)
      }
      button.addEventListener('mousedown', event => event.preventDefault())
      button.addEventListener('click', () => {
        view.dispatch({ effects: closeHoverTooltips })
        action.run(view)
      })
      row.append(button)
    }
    box.append(row)
    dom.append(box)
  }
  return dom
}

// The view dispatches in a microtask, because CodeMirror calls `create` and
// `destroy` while it updates.
const tooltipFor = (items: TipItem[], at?: Hovered): Tooltip => ({
  pos: Math.min(...items.map(one => one.from)),
  end: Math.max(...items.map(one => one.to)),
  above: false,
  create: view => {
    const releases = items.flatMap(item => {
      const id = linkId(item)
      return id === undefined ? [] : [markLinkShown(id)]
    })
    const send = (value: Hovered | null): void =>
      queueMicrotask(() => {
        if (view.dom.isConnected && (value !== null || view.state.field(hovered) === at)) view.dispatch({ effects: setHovered.of(value) })
      })
    if (at !== undefined) send(at)
    return {
      dom: tipDom(view, items),
      destroy: () => {
        releases.forEach(release => release())
        if (at !== undefined) send(null)
      },
    }
  },
})

const keyOf = (items: TipItem[]): string =>
  items.map(one => `${one.id}:${one.text}:${one.actions.map(action => action.label).join(',')}`).join('|')

type Shown = { key: string; tooltip: Tooltip | null }

const caretTip = StateField.define<Shown>({
  create: state => shownFor(state),
  update: (prev, tr) => {
    const next = shownFor(tr.state)
    return next.key === prev.key ? prev : next
  },
  provide: field => showTooltip.compute([field, hovered], state => (state.field(hovered) === null ? state.field(field).tooltip : null)),
})

const shownFor = (state: EditorState): Shown => {
  const items = tipsAtCaret(state)
  return items.length === 0 ? { key: '', tooltip: null } : { key: keyOf(items), tooltip: tooltipFor(items) }
}

const hoverTip = hoverTooltip(
  (view, pos, side) => {
    const items = tipsAtPoint(view.state, pos, side)
    if (items.length === 0) return null
    const shown = view.state.field(caretTip)
    if (shown.key === keyOf(items)) return null
    return tooltipFor(items, { pos, side })
  },
  { hideOnChange: true },
)

// Tab presses the badged action of the open tooltip when the page has the
// focus on no control, for example after a click on the tooltip.
const tabOutside = ViewPlugin.define(view => {
  const onKey = (event: KeyboardEvent): void => {
    if (event.key !== 'Tab' || event.defaultPrevented || event.shiftKey || event.altKey || event.ctrlKey || event.metaKey) return
    if (view.state.field(hovered) === null || view.hasFocus) return
    const active = document.activeElement
    if (active !== null && active !== document.body && !view.dom.contains(active) && !active.closest('.cm-tooltip')) return
    if (tabAction(view)) event.preventDefault()
  }
  document.addEventListener('keydown', onKey)
  return { destroy: () => document.removeEventListener('keydown', onKey) }
})

export const tips: Extension = [hovered, caretTip, hoverTip, tabOutside]
