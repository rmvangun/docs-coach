// The edit rules. The editor refuses a change to the text unless it comes
// from the person's own input (typing, deleting, cut, paste, drop, undo,
// redo, or a line break), or it is one of the changes that the plugin may
// make on the accept key. Each of those is a change that the person saw first,
// as a ghost, or for a link or a fix as a tooltip:
//
// - a scaffold: a header, a code block, or a diagram at the end of the draft;
// - a rephrase: the words of one long sentence, replaced by the words that
//   the ghost block showed;
// - a link: the person's own words, put in a Markdown link, to the URL that
//   the tooltip showed;
// - a fix: the words of one flagged word or phrase, replaced by the
//   suggestion that the tooltip of the flag showed;
// - a refresh: a block of code that the plugin inserted earlier, replaced by
//   the block that the ghost showed, the same lines of its source file as
//   the file has them now.
//
// The plugin cannot write text in any other way. This module decides on a
// plain description of the change, so that the rules have a test that
// needs no editor.

import { isLinkMarkupOnly, linkEdits, type Edit } from './links'

export type EditInfo = {
  // The user event of the change, such as `input.type` or `delete.backward`.
  event: string | undefined
  // The mark that the plugin put on its own change.
  mark?: 'scaffold' | 'leadin' | 'rephrase' | 'link' | 'fix' | 'refresh' | 'load'
  edits: Edit[]
  // The text before the change.
  before: string
}

// What the editor offers now, as a ghost the person can see.
export type Offered =
  | { kind: 'scaffold'; text: string }
  | { kind: 'leadin'; at: number; text: string }
  | { kind: 'rephrase'; from: number; to: number; text: string }
  | { kind: 'link'; from: number; to: number; url: string }
  | { kind: 'fix'; from: number; to: number; text: string }
  | { kind: 'refresh'; from: number; to: number; text: string }

export type Verdict = { isAllowed: true } | { isAllowed: false; reason: string }

const yes: Verdict = { isAllowed: true }
const no = (reason: string): Verdict => ({ isAllowed: false, reason })

// A line break, list marker, or indent that the editor adds for Enter.
const LAYOUT = /^\s*([-*+>]|\d{1,9}[.)])?[ \t]*(\[[ xX]\][ \t]*)?$/

// True when `text` is one fenced block, from its opening fence to its
// closing fence.
const isFenced = (text: string): boolean => /^```[\w+-]*\n[\s\S]*\n```$/.test(text) && text.indexOf('\n```', 3) === text.length - 4

// Decides on a change. `offered` is the ghost that the change claims to
// accept, or undefined when the editor offers none. A marked change has to
// match that ghost exactly.
export const classifyEdit = (info: EditInfo, offered: Offered | undefined): Verdict => {
  if (info.edits.length === 0) return yes
  if (info.mark === 'load') return yes
  if (info.mark === 'scaffold') {
    const [one] = info.edits
    const isEnd = one !== undefined && one.from === info.before.length && one.to === info.before.length
    if (info.edits.length === 1 && isEnd && offered?.kind === 'scaffold' && one.insert === offered.text) return yes
    return no('The text is not the offered block.')
  }
  if (info.mark === 'leadin') {
    const [one] = info.edits
    if (
      info.edits.length === 1 &&
      one !== undefined &&
      offered?.kind === 'leadin' &&
      one.from === offered.at &&
      one.to === offered.at &&
      one.insert === offered.text
    ) {
      return yes
    }
    return no('The text is not the offered block.')
  }
  if (info.mark === 'rephrase') {
    const [one] = info.edits
    if (
      info.edits.length === 1 &&
      one !== undefined &&
      offered?.kind === 'rephrase' &&
      one.from === offered.from &&
      one.to === offered.to &&
      one.insert === offered.text &&
      !offered.text.includes('\n') &&
      !info.before.slice(one.from, one.to).includes('\n')
    ) {
      return yes
    }
    return no('The text is not the offered rephrase.')
  }
  if (info.mark === 'fix') {
    const [one] = info.edits
    if (
      info.edits.length === 1 &&
      one !== undefined &&
      offered?.kind === 'fix' &&
      one.from === offered.from &&
      one.to === offered.to &&
      one.insert === offered.text &&
      !offered.text.includes('\n') &&
      !info.before.slice(one.from, one.to).includes('\n')
    ) {
      return yes
    }
    return no('The text is not the offered fix.')
  }
  if (info.mark === 'refresh') {
    const [one] = info.edits
    if (
      info.edits.length === 1 &&
      one !== undefined &&
      offered?.kind === 'refresh' &&
      one.from === offered.from &&
      one.to === offered.to &&
      one.insert === offered.text &&
      isFenced(offered.text) &&
      isFenced(info.before.slice(one.from, one.to))
    ) {
      return yes
    }
    return no('The text is not the offered block.')
  }
  if (info.mark === 'link') {
    if (offered?.kind !== 'link' || !isLinkMarkupOnly(info.before, info.edits)) return no('The change adds more than a link.')
    const want = linkEdits(offered.from, offered.to, offered.url)
    const isSame = info.edits.length === want.length && want.every(one => info.edits.some(edit => edit.from === one.from && edit.to === one.to && edit.insert === one.insert))
    return isSame ? yes : no('The change is not the offered link.')
  }
  const event = info.event ?? ''
  // CodeMirror sets `input.paste` for a paste, `input.drop` for a drop of
  // outside text, `move.drop` for a drop of text from the draft, and
  // `delete.cut` for a cut. The text has no length limit.
  if (event.startsWith('delete') || event === 'undo' || event === 'redo' || event.startsWith('move')) return yes
  if (event.startsWith('input.type') || event.startsWith('input.paste') || event.startsWith('input.drop')) return yes
  if (event === 'input') {
    return info.edits.every(one => LAYOUT.test(one.insert)) ? yes : no('Only a line break or a list marker is allowed.')
  }
  return no('The editor refused a change that did not come from you.')
}
