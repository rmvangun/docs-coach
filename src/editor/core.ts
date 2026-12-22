// The editor core: the rules that make the editor a place where the person
// writes. It has no DOM code at load, so that a Node test can run it with
// the real CodeMirror state and history.
//
// - A filter refuses each change that the person did not type, except the
//   five that the plugin may make on the accept key or a click, each after
//   the person saw it: a scaffold, a block under a lead-in, a rephrase of
//   one sentence, a link, and the fix of a flagged word.
// - The ghost block shows the section header, the Mermaid diagram, and the
//   code that the repository holds. It is not in the text until the person accepts it.
// - A paragraph that leads in to a block, such as "To install the plugin,
//   run:", gets the matching block as a ghost under it.
// - The notes sit in the margin of the sentence they are about. An edit of
//   that sentence removes the note. A note about a long sentence may come
//   with a rephrase, which shows as a ghost block under the sentence.
// - A link suggestion is an underline on the person's own words. Its tooltip
//   shows the URL. It adds markup and no words.
// - The text holds only marks on the person's own words and the ghosts. The
//   open question and the coverage show in the coach column.

import { isolateHistory } from '@codemirror/commands'
import { forEachDiagnostic, type Action, type Diagnostic } from '@codemirror/lint'
import {
  Annotation,
  EditorState,
  StateEffect,
  StateField,
  Transaction,
  type Text,
  type TransactionSpec,
} from '@codemirror/state'
import { Decoration, EditorView, WidgetType, type DecorationSet } from '@codemirror/view'

import { ghostDom, themeField } from './preview'
import { LINK_SHOWN_MAX, linkEdits, type Edit } from '../../lib/links'
import { addNote, dismissNote, isEdited, mapPos, stepNotes, type Delta } from '../../lib/notes'
import { classifyEdit, type Offered } from '../../lib/rules'
import { paragraphAt } from '../../lib/text'
import { isCaretNear, leadInFor, type LeadIn } from '../../lib/leadin'
import { offerFor, offerText, type Offer } from '../../lib/scaffold'
import { nextQuestion } from '../../lib/questions'
import { snippetTopic, type Snippet } from '../../lib/research'
import { sectionsOf, type Rework, type ReworkSection } from '../../lib/rework'
import type { Theme } from './diagram'
import type { Brief, Note, Question, TopicStatus } from '../../lib/types'

// ---- the marks of the plugin's own changes ------------------------------

export type Mark = 'scaffold' | 'leadin' | 'rephrase' | 'link' | 'fix' | 'refresh' | 'load'
export const markOf = Annotation.define<Mark>()

// The id of the suggestion that a marked change accepts.
export const offerOf = Annotation.define<string>()

// ---- the model: the brief and the state of its topics -------------------

// `isRework` is true for a doc that had text when the coach began. `rework`
// is the last reading of that doc, and it is absent until the first reading
// arrives.
export type Model = {
  brief: Brief
  statuses: TopicStatus[]
  skippedQuestions: string[]
  isRework?: boolean
  rework?: Rework
  // The words of the word list of the repository.
  words?: string[]
  // The blocks of code that research found in the repositories.
  snippets?: Snippet[]
}

export const setModel = StateEffect.define<Model>()

const emptyModel: Model = { brief: { topics: [] }, statuses: [], skippedQuestions: [] }

export const modelField = StateField.define<Model>({
  create: () => emptyModel,
  update(model, tr) {
    for (const effect of tr.effects) if (effect.is(setModel)) return effect.value
    return model
  },
})

// ---- the blocks that the accept key inserted -----------------------------

export const setScaffolds = StateEffect.define<string[]>()

// The text of each block that the accept key inserted and that is still
// whole in the draft. Undo or an edit inside a block removes it from the
// list, and the block then counts as the person's text.
export const scaffoldsField = StateField.define<string[]>({
  create: () => [],
  update(list, tr) {
    let next = list
    for (const effect of tr.effects) if (effect.is(setScaffolds)) next = effect.value
    if (!tr.docChanged) return next
    const mark = tr.annotation(markOf)
    if (mark === 'scaffold' || mark === 'leadin' || mark === 'refresh') {
      tr.changes.iterChanges((_fromA, _toA, _fromB, _toB, inserted) => {
        next = [...next, inserted.toString()]
      })
    }
    const doc = tr.newDoc.toString()
    const kept = next.filter(text => doc.includes(text))
    return kept.length === next.length ? next : kept
  },
})

// The sections of each doc that the editor held. A doc of the editor never
// changes, so a caret move reads the stored sections.
const sectionCache = new WeakMap<Text, ReworkSection[]>()

const sectionsIn = (doc: Text): ReworkSection[] => {
  const held = sectionCache.get(doc)
  if (held !== undefined) return held
  const found = sectionsOf(doc.toString())
  sectionCache.set(doc, found)
  return found
}

// The ids of the topics that the section of the caret covers in part, or
// undefined when no reading of the doc is there. A section is found by the
// text of its heading, as its label is.
const nearOf = (state: EditorState, rework: Rework | undefined): string[] | undefined => {
  if (rework === undefined) return undefined
  const line = state.doc.lineAt(state.selection.main.head).number
  const section = sectionsIn(state.doc).find(one => one.from <= line && line <= one.to)
  if (section === undefined) return []
  return rework.topics.filter(one => one.state === 'partly' && one.heading === section.heading).map(one => one.id)
}

export const questionOf = (state: EditorState): Question | undefined => {
  const model = state.field(modelField)
  const isRework = model.isRework === true
  const near = isRework ? nearOf(state, model.rework) : undefined
  return nextQuestion(model.brief, model.statuses, model.skippedQuestions, isRework, near)
}

// ---- the ghost block -----------------------------------------------------

export type Ghost = { offer: Offer; text: string }

// Gives the scaffold that the editor offers now: the header and the code
// that the draft lacks for the topic of the current question.
export const ghostOf = (state: EditorState): Ghost | undefined => {
  if (leadInOf(state) !== undefined) return undefined
  const question = questionOf(state)
  if (question === undefined) return undefined
  const topic = state.field(modelField).brief.topics.find(one => one.id === question.topicId)
  const doc = state.doc.toString()
  const offer = offerFor(topic, doc)
  return offer === undefined ? undefined : { offer, text: offerText(offer, doc) }
}

// The id of the ghost that the person clicked once, or undefined. The id is
// `scaffold`, `leadin`, or `rephrase:<note id>`.
export const SCAFFOLD_ID = 'scaffold'
export const LEADIN_ID = 'leadin'
export const rephraseId = (noteId: string): string => `rephrase:${noteId}`
export const refreshId = (noteId: string): string => `refresh:${noteId}`

export const selectGhost = StateEffect.define<string | undefined>()

export const ghostSelected = StateField.define<string | undefined>({
  create: () => undefined,
  update(selected, tr) {
    for (const effect of tr.effects) if (effect.is(selectGhost)) return effect.value
    return tr.docChanged ? undefined : selected
  },
})

class GhostWidget extends WidgetType {
  constructor(
    readonly text: string,
    readonly isSelected: boolean,
    readonly theme: Theme,
  ) {
    super()
  }

  eq(other: GhostWidget): boolean {
    return other.text === this.text && other.isSelected === this.isSelected && other.theme === this.theme
  }

  toDOM(view: EditorView): HTMLElement {
    const box = document.createElement('div')
    box.className = this.isSelected ? 'ghost ghost-selected' : 'ghost'
    box.dataset.ghost = SCAFFOLD_ID
    box.setAttribute('role', 'button')
    box.setAttribute('aria-label', 'Suggested block from the repository. Press Tab to add it.')
    const code = ghostDom(this.text, this.theme, () => view.requestMeasure())
    const hint = document.createElement('div')
    hint.className = 'ghost-hint'
    hint.textContent = this.isSelected ? 'Press Tab or click again to add this to your draft.' : 'From the repository. Click to select.'
    box.append(code, hint)
    return box
  }

  ignoreEvent(): boolean {
    return false
  }
}

export const ghostDecorations = StateField.define<DecorationSet>({
  create: state => buildGhost(state),
  update: (old, tr) => (tr.docChanged || tr.effects.length > 0 ? buildGhost(tr.state) : old),
  provide: field => EditorView.decorations.from(field),
})

const buildGhost = (state: EditorState): DecorationSet => {
  const ghost = ghostOf(state)
  if (ghost === undefined) return Decoration.none
  const widget = new GhostWidget(ghost.text, state.field(ghostSelected) === SCAFFOLD_ID, state.field(themeField, false) ?? 'light')
  return Decoration.set([Decoration.widget({ widget, block: true, side: 1 }).range(state.doc.length)])
}

// Gives the transaction that adds the offered block at the end of the
// draft, as one step that one undo removes.
export const scaffoldSpec = (state: EditorState): TransactionSpec | undefined => {
  const ghost = ghostOf(state)
  if (ghost === undefined) return undefined
  const end = state.doc.length
  return {
    changes: { from: end, insert: ghost.text },
    selection: { anchor: end + ghost.text.length },
    annotations: [markOf.of('scaffold'), Transaction.userEvent.of('input.scaffold'), isolateHistory.of('full')],
    scrollIntoView: true,
  }
}

export const acceptScaffold = (view: EditorView): boolean => {
  const spec = scaffoldSpec(view.state)
  if (spec === undefined) return false
  view.dispatch(spec)
  return true
}

// ---- the block under a lead-in -------------------------------------------

// Gives the block that a lead-in paragraph of the draft asks for. The
// ghost of the end of the draft waits while one is on offer.
export const leadInOf = (state: EditorState): LeadIn | undefined => {
  const model = state.field(modelField)
  const found = (model.snippets ?? []).map(snippetTopic)
  if (model.brief.topics.length + found.length === 0) return undefined
  const skipped = new Set(model.statuses.filter(one => one.skipped).map(one => one.id))
  const brief = found.length === 0 ? model.brief : { ...model.brief, topics: [...model.brief.topics, ...found] }
  return leadInFor(brief, skipped, state.doc.toString(), state.selection.main.head)
}

class LeadInWidget extends WidgetType {
  constructor(
    readonly block: string,
    readonly kind: LeadIn['kind'],
    readonly isSelected: boolean,
    readonly theme: Theme,
  ) {
    super()
  }

  eq(other: LeadInWidget): boolean {
    return other.block === this.block && other.isSelected === this.isSelected && other.theme === this.theme
  }

  toDOM(view: EditorView): HTMLElement {
    const box = document.createElement('div')
    box.className = this.isSelected ? 'ghost ghost-selected' : 'ghost'
    box.dataset.ghost = LEADIN_ID
    box.setAttribute('role', 'button')
    box.setAttribute('aria-label', 'Suggested block from the repository. Press Tab to add it.')
    const code = ghostDom(this.block, this.theme, () => view.requestMeasure())
    const hint = document.createElement('div')
    hint.className = 'ghost-hint'
    const what = this.kind === 'mermaid' ? 'diagram' : 'code'
    hint.textContent = this.isSelected
      ? `Press Tab or click again to add this ${what} to your draft.`
      : `The ${what} for this paragraph, from the repository. Click to select.`
    box.append(code, hint)
    return box
  }

  ignoreEvent(): boolean {
    return false
  }
}

export const leadInDecorations = StateField.define<DecorationSet>({
  create: state => buildLeadIn(state),
  update: (old, tr) => (tr.docChanged || tr.selection !== undefined || tr.effects.length > 0 ? buildLeadIn(tr.state) : old),
  provide: field => EditorView.decorations.from(field),
})

const buildLeadIn = (state: EditorState): DecorationSet => {
  const lead = leadInOf(state)
  if (lead === undefined) return Decoration.none
  const widget = new LeadInWidget(lead.block, lead.kind, state.field(ghostSelected) === LEADIN_ID, state.field(themeField, false) ?? 'light')
  const side = lead.at < state.doc.length ? -1 : 1
  return Decoration.set([Decoration.widget({ widget, block: true, side }).range(lead.at)])
}

// Gives the transaction that adds the block under the lead-in, as one step
// that one undo removes.
export const leadInSpec = (state: EditorState): TransactionSpec | undefined => {
  const lead = leadInOf(state)
  if (lead === undefined) return undefined
  return {
    changes: { from: lead.at, insert: lead.insert },
    selection: { anchor: lead.anchor },
    annotations: [markOf.of('leadin'), Transaction.userEvent.of('input.leadin'), isolateHistory.of('full')],
    scrollIntoView: true,
  }
}

// ---- the rephrase ghost --------------------------------------------------

// Gives the note with a rephrase whose id is `id`.
export const rephraseOf = (state: EditorState, noteId: string): Note | undefined =>
  state.field(notesField).find(one => one.id === noteId && one.rephrase !== undefined)

// Gives the transaction that replaces the sentence of `note` with its
// rephrase, as one step that one undo removes.
export const rephraseSpec = (note: Note): TransactionSpec | undefined => {
  if (note.rephrase === undefined) return undefined
  return {
    changes: { from: note.from, to: note.to, insert: note.rephrase },
    selection: { anchor: note.from + note.rephrase.length },
    annotations: [markOf.of('rephrase'), offerOf.of(note.id), Transaction.userEvent.of('input.rephrase'), isolateHistory.of('full')],
    scrollIntoView: true,
  }
}

// Gives the node of the note with a refresh whose id is `noteId`.
export const refreshNoteOf = (state: EditorState, noteId: string): Note | undefined =>
  state.field(notesField).find(one => one.id === noteId && one.refresh !== undefined)

// Gives the transaction that replaces the stale block of `note` with the
// block as its source file has it now, as one step that one undo removes.
export const refreshSpec = (note: Note): TransactionSpec | undefined => {
  if (note.refresh === undefined) return undefined
  return {
    changes: { from: note.from, to: note.to, insert: note.refresh },
    selection: { anchor: note.from + note.refresh.length },
    annotations: [markOf.of('refresh'), offerOf.of(note.id), Transaction.userEvent.of('input.refresh'), isolateHistory.of('full')],
    scrollIntoView: true,
  }
}

class RephraseWidget extends WidgetType {
  constructor(
    readonly id: string,
    readonly text: string,
    readonly isSelected: boolean,
    readonly isRefresh = false,
  ) {
    super()
  }

  eq(other: RephraseWidget): boolean {
    return other.id === this.id && other.text === this.text && other.isSelected === this.isSelected && other.isRefresh === this.isRefresh
  }

  toDOM(): HTMLElement {
    const box = document.createElement('div')
    box.className = this.isSelected ? 'ghost ghost-rephrase ghost-selected' : 'ghost ghost-rephrase'
    box.dataset.ghost = this.isRefresh ? refreshId(this.id) : rephraseId(this.id)
    box.setAttribute('role', 'button')
    box.setAttribute(
      'aria-label',
      this.isRefresh
        ? `The block above, as its source file has it now: ${this.text} Press Tab to use it.`
        : `Suggested rephrase of the sentence above: ${this.text} Press Tab to use it.`,
    )
    const label = document.createElement('div')
    label.className = 'ghost-label'
    label.textContent = this.isRefresh ? 'The block above, as its source file has it now' : 'A rephrase of the sentence above'
    const body = document.createElement('div')
    body.className = 'wc-ghost-text'
    body.textContent = this.text
    const hint = document.createElement('div')
    hint.className = 'ghost-hint'
    hint.textContent = this.isRefresh
      ? this.isSelected
        ? 'Press Tab or click again to replace the block.'
        : 'Click to select, or press Tab with the cursor in this block.'
      : this.isSelected
        ? 'Press Tab or click again to replace the sentence.'
        : 'Click to select, or press Tab with the cursor in this paragraph.'
    box.append(label, body, hint)
    return box
  }

  ignoreEvent(): boolean {
    return false
  }
}

// ---- the link suggestions ------------------------------------------------

// A suggestion to turn `from`..`to`, words of the person, into a link.
export type LinkSuggestion = { id: string; from: number; to: number; url: string }

export const addLinkEffect = StateEffect.define<LinkSuggestion>()
export const dismissLinkEffect = StateEffect.define<string>()

export const linksField = StateField.define<LinkSuggestion[]>({
  create: () => [],
  update(list, tr) {
    let next = list
    if (tr.docChanged) {
      const deltas = deltasOf(tr)
      next = next
        .filter(one => !isEdited(one.from, one.to, deltas))
        .map(one => ({ ...one, from: mapPos(one.from, deltas), to: mapPos(one.to, deltas) }))
    }
    for (const effect of tr.effects) {
      if (effect.is(addLinkEffect)) {
        const one = effect.value
        const isTaken = next.some(other => other.id === one.id || (other.from < one.to && other.to > one.from))
        if (!isTaken) next = [...next, one].slice(-LINK_SHOWN_MAX)
      }
      if (effect.is(dismissLinkEffect)) next = next.filter(one => one.id !== effect.value)
    }
    return next
  },
  provide: field =>
    EditorView.decorations.from(field, list =>
      Decoration.set(
        list.map(one => Decoration.mark({ class: 'cm-link-mark cm-look-suggest', attributes: { 'data-url': one.url, 'data-link': one.id } }).range(one.from, one.to)),
        true,
      ),
    ),
})

// Gives the transaction that turns the words of `link` into a Markdown
// link, as one step that one undo removes.
export const linkSpec = (link: LinkSuggestion): TransactionSpec => ({
  changes: linkEdits(link.from, link.to, link.url),
  annotations: [markOf.of('link'), offerOf.of(link.id), isolateHistory.of('full')],
})

// ---- the fix of a flagged word -------------------------------------------

// One suggestion of the local checker: the name on the button, and the text
// that replaces the flagged range.
export type Fix = { label: string; insert: string }

// A spelling or grammar flag. The `fixes` come from the local checker; the
// tooltip of the flag shows each one as a button.
export type FixDiagnostic = Diagnostic & { fixes: Fix[] }

// The id names the words, so a spelling flag and a grammar flag on the same
// word do not offer each other's fix.
const fixId = (from: number, to: number, insert: string): string => `${from}:${to}:${insert}`

// Gives the transaction that replaces the range with the suggestion, as one
// step that one undo removes.
export const fixSpec = (from: number, to: number, fix: Fix): TransactionSpec => ({
  changes: { from, to, insert: fix.insert },
  annotations: [markOf.of('fix'), offerOf.of(fixId(from, to, fix.insert)), Transaction.userEvent.of('input.fix'), isolateHistory.of('full')],
})

// Gives the tooltip buttons of a flag, one for each suggestion.
export const fixActions = (fixes: Fix[]): Action[] =>
  fixes.map(fix => ({
    name: fix.label,
    apply: (view, from, to) => {
      view.dispatch(fixSpec(from, to, fix))
    },
  }))

// Finds the suggestion that the id names among the flags of the state.
const fixOffered = (state: EditorState, id: string | undefined): Offered | undefined => {
  let found: Offered | undefined
  forEachDiagnostic(state, (diagnostic, from, to) => {
    const fixes = (diagnostic as Partial<FixDiagnostic>).fixes ?? []
    fixes.forEach(fix => {
      if (fixId(from, to, fix.insert) === id) found = { kind: 'fix', from, to, text: fix.insert }
    })
  })
  return found
}

// ---- the accept key ------------------------------------------------------

// The links whose tooltip is open. The accept key applies a link only after
// its tooltip has shown the URL.
const shownLinks = new Map<string, number>()

// Records that the tooltip of the link `id` is open. Gives the function that
// records the close.
export const markLinkShown = (id: string): (() => void) => {
  shownLinks.set(id, (shownLinks.get(id) ?? 0) + 1)
  return () => {
    const left = (shownLinks.get(id) ?? 0) - 1
    if (left > 0) shownLinks.set(id, left)
    else shownLinks.delete(id)
  }
}

export const isLinkShown = (id: string): boolean => shownLinks.has(id)

// Gives the transaction that the accept key makes now, or undefined. The
// ghost that the person clicked comes first. Then a rephrase of the paragraph
// that holds the caret, then a link on the words that hold the caret (only
// when its tooltip is open), then
// the scaffold when the caret is at the end of the draft.
export const acceptSpec = (state: EditorState): TransactionSpec | undefined => {
  const selected = state.field(ghostSelected)
  const head = state.selection.main.head
  if (selected === SCAFFOLD_ID) return scaffoldSpec(state)
  if (selected === LEADIN_ID) return leadInSpec(state)
  if (selected?.startsWith('rephrase:') === true) {
    const note = rephraseOf(state, selected.slice('rephrase:'.length))
    return note === undefined ? undefined : rephraseSpec(note)
  }
  if (selected?.startsWith('refresh:') === true) {
    const note = refreshNoteOf(state, selected.slice('refresh:'.length))
    return note === undefined ? undefined : refreshSpec(note)
  }
  const doc = state.doc.toString()
  const stale = state.field(notesField).find(one => one.refresh !== undefined && head >= one.from && head < one.to)
  if (stale !== undefined) return refreshSpec(stale)
  for (const note of state.field(notesField)) {
    if (note.rephrase === undefined) continue
    const range = paragraphAt(doc, note.from)
    if (head >= range.start && head <= range.end) return rephraseSpec(note)
  }
  const { from: selFrom, to: selTo } = state.selection.main
  const link = state.field(linksField).find(one => (head >= one.from && head <= one.to) || (selFrom !== selTo && selFrom < one.to && selTo > one.from))
  if (link !== undefined && isLinkShown(link.id)) return linkSpec(link)
  const lead = leadInOf(state)
  if (lead !== undefined && isCaretNear(lead, head)) return leadInSpec(state)
  if (head === state.doc.length) return scaffoldSpec(state)
  return undefined
}

export const accept = (view: EditorView): boolean => {
  const spec = acceptSpec(view.state)
  if (spec === undefined) return false
  view.dispatch(spec)
  return true
}

// Accepts the ghost with `id`, for a click on it.
export const acceptGhost = (view: EditorView, id: string): boolean => {
  const spec =
    id === SCAFFOLD_ID
      ? scaffoldSpec(view.state)
      : id === LEADIN_ID
        ? leadInSpec(view.state)
        : id.startsWith('rephrase:')
        ? (() => {
            const note = rephraseOf(view.state, id.slice('rephrase:'.length))
            return note === undefined ? undefined : rephraseSpec(note)
          })()
        : id.startsWith('refresh:')
        ? (() => {
            const note = refreshNoteOf(view.state, id.slice('refresh:'.length))
            return note === undefined ? undefined : refreshSpec(note)
          })()
        : undefined
  if (spec === undefined) return false
  view.dispatch(spec)
  return true
}

// ---- the filter ----------------------------------------------------------

export type Refuse = (reason: string) => void

const editsOf = (tr: Transaction): Edit[] => {
  const edits: Edit[] = []
  tr.changes.iterChanges((from, to, _fromB, _toB, inserted) => {
    edits.push({ from, to, insert: inserted.toString() })
  })
  return edits
}

// A paste, a drop, and a cut are each their own undo step, so that one undo
// removes the whole paste even when the person types right after it.
const ownStep = EditorState.transactionExtender.of(tr =>
  tr.docChanged && /^(input\.paste|input\.drop|move\.drop|delete\.cut)/.test(tr.annotation(Transaction.userEvent) ?? '')
    ? { annotations: isolateHistory.of('full') }
    : null,
)

// The filter. `onRefuse` gets the reason, to show to the person.
export const editRules = (onRefuse: Refuse) => [
  ownStep,
  EditorState.transactionFilter.of(tr => {
    if (!tr.docChanged) return tr
    const mark = tr.annotation(markOf)
    const needsBefore = mark === 'scaffold' || mark === 'leadin' || mark === 'rephrase' || mark === 'link' || mark === 'fix' || mark === 'refresh'
    const verdict = classifyEdit(
      {
        event: tr.annotation(Transaction.userEvent),
        ...(mark === undefined ? {} : { mark }),
        edits: editsOf(tr),
        before: needsBefore ? tr.startState.doc.toString() : '',
      },
      mark === undefined ? undefined : offeredFor(tr.startState, mark, tr.annotation(offerOf)),
    )
    if (verdict.isAllowed) return tr
    onRefuse(verdict.reason)
    return []
  }),
]

// Gives what the editor offers for a marked change, as the edit rules read it.
const offeredFor = (state: EditorState, mark: Mark, id: string | undefined): Offered | undefined => {
  if (mark === 'scaffold') {
    const text = ghostOf(state)?.text
    return text === undefined ? undefined : { kind: 'scaffold', text }
  }
  if (mark === 'leadin') {
    const lead = leadInOf(state)
    return lead === undefined ? undefined : { kind: 'leadin', at: lead.at, text: lead.insert }
  }
  if (mark === 'rephrase') {
    const note = id === undefined ? undefined : rephraseOf(state, id)
    return note?.rephrase === undefined ? undefined : { kind: 'rephrase', from: note.from, to: note.to, text: note.rephrase }
  }
  if (mark === 'fix') return fixOffered(state, id)
  if (mark === 'refresh') {
    const note = id === undefined ? undefined : refreshNoteOf(state, id)
    return note?.refresh === undefined ? undefined : { kind: 'refresh', from: note.from, to: note.to, text: note.refresh }
  }
  if (mark === 'link') {
    const link = state.field(linksField).find(one => one.id === id)
    return link === undefined ? undefined : { kind: 'link', from: link.from, to: link.to, url: link.url }
  }
  return undefined
}

// ---- the notes -----------------------------------------------------------

export const addNoteEffect = StateEffect.define<Note>()
export const dismissNoteEffect = StateEffect.define<string>()

const deltasOf = (tr: Transaction): Delta[] => {
  const deltas: Delta[] = []
  tr.changes.iterChanges((from, to, _fromB, _toB, inserted) => {
    deltas.push({ from, to, length: inserted.length })
  })
  return deltas
}

// The purpose of a mark sets its color and line. An error to fix is red and
// wavy. A fact to check is amber and wavy. A recommendation that the accept
// key applies is blue and dashed. A note about the writing is violet and dotted.
export type Look = 'error' | 'check' | 'suggest' | 'note'

export const lookOfNote = (note: Note): Look =>
  note.refresh !== undefined || note.kind === 'claim' ? 'check' : note.rephrase !== undefined ? 'suggest' : 'note'

export const notesField = StateField.define<Note[]>({
  create: () => [],
  update(notes, tr) {
    let next = tr.docChanged ? stepNotes(notes, deltasOf(tr)) : notes
    for (const effect of tr.effects) {
      if (effect.is(addNoteEffect)) next = addNote(next, effect.value)
      if (effect.is(dismissNoteEffect)) next = dismissNote(next, effect.value)
    }
    return next
  },
  provide: field => [
    EditorView.decorations.from(field, notes =>
      Decoration.set(
        notes
          .filter(note => note.qTo > note.qFrom)
          .map(note => Decoration.mark({ class: `cm-note-quote cm-look-${lookOfNote(note)}`, attributes: { 'data-note': note.id } }).range(note.qFrom, note.qTo)),
        true,
      ),
    ),
    EditorView.decorations.compute([field, ghostSelected], state => {
      const selected = state.field(ghostSelected)
      return Decoration.set(
        state.field(field)
          .filter(note => note.rephrase !== undefined || note.refresh !== undefined)
          .map(note =>
            Decoration.widget({
              widget:
                note.refresh !== undefined
                  ? new RephraseWidget(note.id, note.refresh, selected === refreshId(note.id), true)
                  : new RephraseWidget(note.id, note.rephrase ?? '', selected === rephraseId(note.id)),
              block: true,
              side: 1,
            }).range(state.doc.lineAt(Math.min(note.to, state.doc.length)).to),
          ),
        true,
      )
    }),
  ],
})

// ---- a new paragraph ------------------------------------------------------

// True when the caret is on a blank line that follows a blank line: the
// person started a new paragraph.
export const isNewParagraph = (state: EditorState): boolean => {
  const { head, empty } = state.selection.main
  if (!empty || head < 2) return false
  return state.doc.lineAt(head).length === 0 && state.doc.sliceString(head - 2, head) === '\n\n'
}
