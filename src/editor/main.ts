// The editor page. It builds the editor on the left and the coach column
// on the right. The page reads and writes only through the editor server.
// It never writes to the document file by itself: the Save button asks the
// plugin to do it.

import { defaultKeymap, history, historyKeymap } from '@codemirror/commands'
import { syntaxHighlighting } from '@codemirror/language'
import { EditorState } from '@codemirror/state'
import { EditorView, drawSelection, keymap } from '@codemirror/view'

import { codeColors, markdownLanguage } from './languages'
import { preview, setTheme } from './preview'
import { grammar } from './grammar'
import { setAddWord, spelling } from './spelling'
import { applyKnownLinks, applyReview, type ReviewReply } from './review'
import { applyStale, staleField, type StaleReply } from './stale'
import {
  accept,
  acceptGhost,
  askDecorations,
  dismissLinkEffect,
  dismissNoteEffect,
  editRules,
  ghostDecorations,
  leadInDecorations,
  ghostSelected,
  isNewParagraph,
  linkSpec,
  linksField,
  modelField,
  notesField,
  rephraseId,
  refreshSpec,
  refreshId,
  rephraseSpec,
  scaffoldsField,
  selectGhost,
  setModel,
  setScaffolds,
  type Model,
} from './core'
import { MAX_VISIBLE } from '../../lib/notes'
import { label, isComplete, missingSections, remaining } from '../../lib/coverage'
import type { RawLink } from '../../lib/links'
import { Tracker, isBreakChange } from '../../lib/tracker'
import type { Rework } from '../../lib/rework'
import type { TopicStatus } from '../../lib/types'

const params = new URLSearchParams(location.search)
const token = params.get('t') ?? ''
const doc = params.get('d') ?? ''
const api = (path: string): string => `${path}?t=${encodeURIComponent(token)}&d=${encodeURIComponent(doc)}`

const byId = (id: string): HTMLElement => {
  const found = document.getElementById(id)
  if (found === null) throw new Error(`The page has no #${id}.`)
  return found
}

const el = (tag: string, className?: string, text?: string): HTMLElement => {
  const node = document.createElement(tag)
  if (className !== undefined) node.className = className
  if (text !== undefined) node.textContent = text
  return node
}

const button = (text: string, onClick: () => void, className = 'btn'): HTMLButtonElement => {
  const node = el('button', className, text) as HTMLButtonElement
  node.type = 'button'
  node.addEventListener('click', onClick)
  return node
}

const post = async (path: string, body: unknown): Promise<Record<string, unknown>> => {
  const reply = await fetch(api(path), {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  })
  if (!reply.ok) throw new Error(`The server answered ${reply.status}.`)
  return (await reply.json()) as Record<string, unknown>
}

setAddWord(async word => {
  const answer = await post('/api/word', { word })
  if (answer.ok !== true || !Array.isArray(answer.words)) throw new Error('The word was not added.')
  return answer.words.filter((one): one is string => typeof one === 'string')
})

type DocState = {
  path: string
  text: string
  brief: Model['brief']
  statuses: TopicStatus[]
  skippedQuestions: string[]
  scaffolds?: string[]
  isRework?: boolean
  rework?: Rework | null
  words?: string[]
  isSaved: boolean
}

const modelFrom = (state: DocState): Model => ({
  brief: state.brief,
  statuses: state.statuses,
  skippedQuestions: state.skippedQuestions,
  isRework: state.isRework === true,
  rework: state.rework ?? undefined,
  words: state.words ?? [],
})

// ---- the state of the page ----------------------------------------------

let message = ''
let isSaved = true
let isDirty = false
let isBusy = false
let problem = ''
let view: EditorView

const tracker = new Tracker()
let pendingReview: { reply: ReviewReply } | undefined
// Known links that wait for the caret to leave the paragraph of their name.
let pendingLinks: RawLink[] = []
let pendingStale: StaleReply | undefined
const notedStale = new Set<string>()

const setMessage = (text: string): void => {
  message = text
  renderStatus()
}

// Presses the first suggestion of the lint tooltip that is open, if any.
const acceptTooltip = (): boolean => {
  const button = document.querySelector<HTMLButtonElement>('.cm-tooltip-lint .cm-diagnosticAction')
  if (button === null) return false
  button.click()
  return true
}

const modelOf = (): Model => view.state.field(modelField)

const setStatuses = (statuses: TopicStatus[]): void => {
  view.dispatch({ effects: setModel.of({ ...modelOf(), statuses }) })
}

// ---- saving the draft copy and the file ----------------------------------

let draftTimer: number | undefined
let isSending = false

// True when the next text that goes to the server starts a new paragraph.
let isUrgent = false

const sendText = async (): Promise<void> => {
  if (isSending) {
    isDirty = true
    return
  }
  isSending = true
  isDirty = false
  const urgent = isUrgent
  isUrgent = false
  try {
    const reply = await post('/api/text', {
      text: view.state.doc.toString(),
      scaffolds: view.state.field(scaffoldsField),
      urgent,
    })
    if (Array.isArray(reply.statuses)) setStatuses(reply.statuses as TopicStatus[])
    problem = ''
  } catch {
    problem = 'The editor cannot reach the server. Your text stays on this page.'
    isDirty = true
  } finally {
    isSending = false
    renderStatus()
    if (isDirty) draftTimer = window.setTimeout(() => void sendText(), 1000)
  }
}

const queueText = (urgent: boolean): void => {
  isSaved = false
  if (urgent) isUrgent = true
  if (draftTimer !== undefined) window.clearTimeout(draftTimer)
  draftTimer = window.setTimeout(() => void sendText(), urgent ? 200 : 500)
}

const saveFile = async (): Promise<void> => {
  setMessage('Saving to the file...')
  try {
    const result = await post('/api/save', { text: view.state.doc.toString() })
    if (result.ok === true) {
      isSaved = true
      setMessage('Saved to the file.')
    } else {
      setMessage(`The file was not saved. ${String(result.error ?? '')}`)
    }
  } catch {
    setMessage('The file was not saved. The server did not answer.')
  }
}

// ---- the coach column ----------------------------------------------------

const renderStatus = (): void => {
  const node = byId('status')
  node.textContent = problem !== '' ? problem : message !== '' ? message : isBusy ? 'The coach is reading.' : ''
  byId('save').textContent = isSaved ? 'Saved' : 'Save to file'
}

const renderCoverage = (): void => {
  const box = byId('coverage')
  box.replaceChildren()
  const model = modelOf()
  box.append(el('h2', 'cap', 'Coverage'))
  const list = el('ul', 'topics')
  for (const topic of model.brief.topics) {
    const status = model.statuses.find(one => one.id === topic.id)
    if (status === undefined) continue
    const row = el('li', `topic state-${status.skipped ? 'skipped' : status.state}`)
    const head = el('div', 'topic-head')
    head.append(el('span', 'topic-title', topic.title), el('span', 'topic-state', label(status)))
    row.append(head)
    row.append(el('div', 'meta', `${topic.level === 'required' ? 'Required' : 'Suggested'} · ${topic.source}`))
    const found = model.rework?.topics.find(one => one.id === topic.id)
    if (found !== undefined && found.state !== 'missing' && !status.skipped) {
      const where = found.heading === '' ? 'the text before the first heading' : `"${found.heading}"`
      row.append(el('div', 'meta', `${found.state === 'covered' ? 'Covered' : 'Partly covered'} by ${where}, lines ${found.from} to ${found.to}`))
    }
    if ((status.state === 'check' || status.state === 'partly') && status.detail !== '' && !status.skipped) {
      const detail = el('div', 'detail')
      detail.append(el('b', '', status.state === 'check' ? 'Check: ' : 'Missing: '), document.createTextNode(status.detail))
      row.append(detail)
    }
    row.append(
      button(status.skipped ? 'Needed' : 'Not needed', () => {
        void post('/api/topic', { id: topic.id, skipped: !status.skipped }).then(reply => {
          setStatuses(reply.statuses as TopicStatus[])
        })
      }, 'btn small'),
    )
    list.append(row)
  }
  box.append(list)
  const loose = (model.rework?.sections ?? []).filter(one => one.level > 1 && one.topics.length === 0)
  if (loose.length > 0) {
    box.append(el('p', 'meta', `No topic matches these sections: ${loose.map(one => one.heading).join(', ')}`))
  }
  const gaps = missingSections(model.brief, view.state.doc.toString())
  if (model.brief.template !== undefined) {
    box.append(
      el(
        'p',
        'meta',
        gaps.length === 0
          ? `Every section of the template ${model.brief.template.source} is in the draft.`
          : `Missing from the draft, by the template ${model.brief.template.source}: ${gaps.join(', ')}`,
      ),
    )
  }
  const left = remaining(model.statuses, model.brief)
  box.append(
    el(
      'p',
      isComplete(model.statuses, model.brief) ? 'done' : 'meta',
      model.brief.topics.length === 0
        ? ''
        : isComplete(model.statuses, model.brief)
          ? 'Every required topic is covered or skipped. The draft is complete.'
          : `${left.length} required ${left.length === 1 ? 'topic is' : 'topics are'} still open.`,
    ),
  )
}

const renderNotes = (): void => {
  const box = byId('notes')
  box.replaceChildren()
  const notes = view.state.field(notesField)
  if (notes.length === 0) return
  box.append(el('h2', 'cap', 'Notes'))
  for (const note of notes) {
    const card = el('div', 'note')
    card.append(el('p', undefined, note.text))
    card.append(el('p', 'meta', `About: ${note.quote}`))
    if (note.rephrase !== undefined) {
      card.append(el('p', 'meta', 'A rephrase of this sentence shows under it.'))
      const spec = rephraseSpec(note)
      if (spec !== undefined) card.append(button('Use rephrase', () => view.dispatch(spec), 'btn small'))
      card.append(
        button('Show', () => {
          view.dispatch({ effects: selectGhost.of(rephraseId(note.id)), selection: { anchor: note.to }, scrollIntoView: true })
          view.focus()
        }, 'btn small'),
      )
    }
    if (note.refresh !== undefined) {
      card.append(el('p', 'meta', 'The block as its source file has it now shows under it.'))
      const spec = refreshSpec(note)
      if (spec !== undefined) card.append(button('Use new block', () => view.dispatch(spec), 'btn small'))
      card.append(
        button('Show', () => {
          view.dispatch({ effects: selectGhost.of(refreshId(note.id)), selection: { anchor: note.to }, scrollIntoView: true })
          view.focus()
        }, 'btn small'),
      )
    }
    card.append(
      button('Dismiss', () => view.dispatch({ effects: dismissNoteEffect.of(note.id) }), 'btn small'),
    )
    box.append(card)
  }
}

const renderLinks = (): void => {
  const box = byId('links')
  box.replaceChildren()
  const links = view.state.field(linksField)
  if (links.length === 0) return
  box.append(el('h2', 'cap', 'Links'))
  for (const link of links) {
    const card = el('div', 'note')
    card.append(el('p', undefined, `Link "${view.state.sliceDoc(link.from, link.to)}" to ${link.url}`))
    card.append(button('Add link', () => view.dispatch(linkSpec(link)), 'btn small'))
    card.append(button('Dismiss', () => view.dispatch({ effects: dismissLinkEffect.of(link.id) }), 'btn small'))
    box.append(card)
  }
}

const renderAll = (): void => {
  renderCoverage()
  renderNotes()
  renderLinks()
  renderStatus()
}

// ---- reviews: notes and links --------------------------------------------

const REVIEW_PAUSE_MS = 1500
const REVIEW_RETRY_MS = 10_000
const REVIEW_TRIES = 3

let reviewTimer: number | undefined
let waiting: string | undefined

const cancelReview = (): void => {
  if (reviewTimer !== undefined) window.clearTimeout(reviewTimer)
  reviewTimer = undefined
  if (waiting !== undefined) tracker.forget(waiting)
  waiting = undefined
}

// True when the caret is inside `paragraph` in the draft.
const isCaretIn = (paragraph: string): boolean => {
  const text = view.state.doc.toString()
  const start = text.indexOf(paragraph)
  const head = view.state.selection.main.head
  return start >= 0 && head >= start && head <= start + paragraph.length
}

// Asks the coach to read `paragraph` after the person paused. The caret
// going back into the paragraph cancels the read.
const scheduleReview = (paragraph: string, tries = 0, delay = REVIEW_PAUSE_MS): void => {
  if (reviewTimer !== undefined) window.clearTimeout(reviewTimer)
  waiting = paragraph
  reviewTimer = window.setTimeout(() => {
    reviewTimer = undefined
    waiting = undefined
    if (!view.state.doc.toString().includes(paragraph) || isCaretIn(paragraph)) {
      tracker.forget(paragraph)
      return
    }
    requestReview(paragraph, tries)
  }, delay)
}

const requestReview = (paragraph: string, tries: number): void => {
  const visible = view.state.field(notesField).length
  void post('/api/review', { paragraph, before: '', visible: Math.min(visible, MAX_VISIBLE) })
    .then(reply => {
      if (reply.isAccepted === true) return
      // The gate refused. Ask again a little later.
      if (tries + 1 < REVIEW_TRIES) scheduleReview(paragraph, tries + 1, REVIEW_RETRY_MS)
      else tracker.forget(paragraph)
    })
    .catch(() => tracker.forget(paragraph))
}

// Asks the server for the known links of the brief over the whole draft.
const requestLinks = (): void => {
  void post('/api/links', {}).catch(() => undefined)
}

const tryLinks = (): void => {
  if (pendingLinks.length === 0) return
  const { waiting, shown } = applyKnownLinks(view, pendingLinks, `k${Date.now().toString(36)}`)
  pendingLinks = waiting
  if (shown.length > 0) void post('/api/tried', { names: shown }).catch(() => undefined)
}

const tryReply = (): void => {
  tryLinks()
  if (pendingStale !== undefined && applyStale(view, pendingStale, notedStale)) pendingStale = undefined
  if (pendingReview === undefined) return
  const done = applyReview(view, pendingReview.reply, `n${Date.now().toString(36)}`)
  if (done) pendingReview = undefined
}

// ---- start ---------------------------------------------------------------

const refuse = (reason: string): void => setMessage(reason)

const start = async (): Promise<void> => {
  const reply = await fetch(api('/api/doc'))
  if (!reply.ok) {
    byId('status').textContent = 'This document is not open. Ask Claude to open it again.'
    return
  }
  const state = (await reply.json()) as DocState
  byId('path').textContent = state.path
  isSaved = state.isSaved

  view = new EditorView({
    parent: byId('editor'),
    state: EditorState.create({
      doc: state.text,
      extensions: [
        modelField,
        scaffoldsField,
        ghostSelected,
        ghostDecorations,
        leadInDecorations,
        notesField,
        staleField,
        linksField,
        askDecorations,
        editRules(refuse),
        history(),
        drawSelection(),
        markdownLanguage(),
        syntaxHighlighting(codeColors),
        preview,
        spelling,
        grammar,
        EditorView.lineWrapping,
        EditorView.contentAttributes.of({ spellcheck: 'false', autocorrect: 'off', autocapitalize: 'off' }),
        keymap.of([
          { key: 'Tab', run: target => acceptTooltip() || accept(target) },
          {
            key: 'Escape',
            run: target =>
              target.state.field(ghostSelected) === undefined ? false : (target.dispatch({ effects: selectGhost.of(undefined) }), true),
          },
          { key: 'Mod-s', preventDefault: true, run: () => (void saveFile(), true) },
          ...defaultKeymap,
          ...historyKeymap,
        ]),
        EditorView.domEventHandlers({
          mousedown: (event, target) => {
            const hit = (event.target as HTMLElement).closest<HTMLElement>('.ghost')
            const id = hit?.dataset.ghost
            if (id === undefined) return false
            event.preventDefault()
            target.focus()
            if (target.state.field(ghostSelected) === id) acceptGhost(target, id)
            else target.dispatch({ effects: selectGhost.of(id) })
            return true
          },
        }),
        EditorView.updateListener.of(update => {
          if (update.docChanged) {
            message = ''
            let at = 0
            let isBreakOnly = true
            update.changes.iterChanges((fromA, toA, fromB, toB, inserted) => {
              at = toB
              if (!isBreakChange(update.startState.sliceDoc(fromA, toA), inserted.toString())) isBreakOnly = false
            })
            // A line break leaves the paragraph that the person was in as the one to read.
            if (!isBreakOnly) tracker.edited(at)
            queueText(isNewParagraph(update.state))
          }
          if (update.docChanged || update.selectionSet) {
            const text = update.state.doc.toString()
            const found = tracker.leave(text, update.state.selection.main.head)
            if (found !== undefined) scheduleReview(found.paragraph.slice(0, 4000))
            if (waiting !== undefined && isCaretIn(waiting)) cancelReview()
            tryReply()
          }
          const before = update.startState
          const changed =
            update.docChanged ||
            before.field(modelField) !== update.state.field(modelField) ||
            before.field(notesField) !== update.state.field(notesField) ||
            before.field(linksField) !== update.state.field(linksField) ||
            before.field(ghostSelected) !== update.state.field(ghostSelected)
          if (changed) renderAll()
        }),
      ],
    }),
  })
  const dark = window.matchMedia('(prefers-color-scheme: dark)')
  const themeOf = (): 'light' | 'dark' => (dark.matches ? 'dark' : 'light')
  dark.addEventListener('change', () => view.dispatch({ effects: setTheme.of(themeOf()) }))
  view.dispatch({
    effects: [setTheme.of(themeOf()), setScaffolds.of(state.scaffolds ?? []), setModel.of(modelFrom(state))],
  })
  byId('save').addEventListener('click', () => void saveFile())
  renderAll()
  connect()
  requestLinks()
}

const connect = (): void => {
  const source = new EventSource(api('/api/events'))
  source.addEventListener('statuses', event => {
    setStatuses((JSON.parse((event as MessageEvent<string>).data) as { statuses: TopicStatus[] }).statuses)
  })
  source.addEventListener('rework', event => {
    const data = JSON.parse((event as MessageEvent<string>).data) as { rework: Rework; statuses: TopicStatus[] }
    view.dispatch({ effects: setModel.of({ ...modelOf(), rework: data.rework, statuses: data.statuses }) })
  })
  source.addEventListener('state', event => {
    const next = JSON.parse((event as MessageEvent<string>).data) as DocState
    view.dispatch({ effects: setModel.of(modelFrom(next)) })
    requestLinks()
  })
  source.addEventListener('busy', () => {
    isBusy = true
    renderStatus()
  })
  source.addEventListener('idle', () => {
    isBusy = false
    renderStatus()
  })
  source.addEventListener('problem', event => {
    const data = JSON.parse((event as MessageEvent<string>).data) as { error: string }
    problem = data.error
    renderStatus()
    window.setTimeout(() => {
      problem = ''
      renderStatus()
    }, 8000)
  })
  source.addEventListener('stale', event => {
    pendingStale = JSON.parse((event as MessageEvent<string>).data) as StaleReply
    tryReply()
  })
  source.addEventListener('links', event => {
    const data = JSON.parse((event as MessageEvent<string>).data) as { links: RawLink[] }
    const names = new Set(pendingLinks.map(one => one.text))
    pendingLinks = [...pendingLinks, ...data.links.filter(one => !names.has(one.text))]
    tryLinks()
  })
  source.addEventListener('review', event => {
    pendingReview = { reply: JSON.parse((event as MessageEvent<string>).data) as ReviewReply }
    tryReply()
  })
}

start().catch(() => {
  byId('status').textContent = 'The editor could not start.'
})
