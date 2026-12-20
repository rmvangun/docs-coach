// The languages that the editor colors inside a fenced code block, and the
// colors. The editor page is one file, so each language is in the bundle.
// A fence with another language name shows as plain code.

import { css } from '@codemirror/lang-css'
import { go } from '@codemirror/lang-go'
import { html } from '@codemirror/lang-html'
import { javascript } from '@codemirror/lang-javascript'
import { json } from '@codemirror/lang-json'
import { python } from '@codemirror/lang-python'
import { yaml } from '@codemirror/lang-yaml'
import { markdown } from '@codemirror/lang-markdown'
import { HighlightStyle, LanguageDescription, LanguageSupport, StreamLanguage, type Language } from '@codemirror/language'
import { shell } from '@codemirror/legacy-modes/mode/shell'
import { toml } from '@codemirror/legacy-modes/mode/toml'
import { GFM } from '@lezer/markdown'
import { tags } from '@lezer/highlight'

const described = [
  LanguageDescription.of({ name: 'JavaScript', alias: ['js', 'jsx', 'mjs', 'cjs'], support: javascript({ jsx: true }) }),
  LanguageDescription.of({ name: 'TypeScript', alias: ['ts', 'tsx'], support: javascript({ jsx: true, typescript: true }) }),
  LanguageDescription.of({ name: 'JSON', alias: ['jsonc'], support: json() }),
  LanguageDescription.of({ name: 'YAML', alias: ['yml'], support: yaml() }),
  LanguageDescription.of({ name: 'Python', alias: ['py'], support: python() }),
  LanguageDescription.of({ name: 'Go', alias: ['golang'], support: go() }),
  LanguageDescription.of({ name: 'CSS', support: css() }),
  LanguageDescription.of({ name: 'HTML', alias: ['xml', 'svg'], support: html() }),
  LanguageDescription.of({ name: 'Shell', alias: ['sh', 'bash', 'zsh', 'console'], support: new LanguageSupport(StreamLanguage.define(shell)) }),
  LanguageDescription.of({ name: 'TOML', support: new LanguageSupport(StreamLanguage.define(toml)) }),
]

// Gives the language for the info string of a fence, such as `ts` or
// `bash {title="x"}`, or undefined when the editor has none.
export const languageFor = (info: string): Language | undefined => {
  const name = info.trim().split(/[\s{]/, 1)[0]?.toLowerCase() ?? ''
  if (name === '') return undefined
  const found = LanguageDescription.matchLanguageName(described, name, false)
  return found?.support?.language
}

// The markdown language of the editor: GitHub style lists, strikethrough and
// links, with the languages above inside fenced code.
export const markdownLanguage = () => markdown({ extensions: [GFM], codeLanguages: info => languageFor(info) ?? null })

// The colors come from the CSS variables of the page, so that the light and
// the dark palette each have their own.
export const codeColors = HighlightStyle.define([
  { tag: [tags.keyword, tags.controlKeyword, tags.operatorKeyword, tags.definitionKeyword, tags.moduleKeyword, tags.modifier, tags.tagName], color: 'var(--syn-keyword)' },
  { tag: [tags.string, tags.special(tags.string), tags.regexp, tags.attributeValue], color: 'var(--syn-string)' },
  { tag: [tags.number, tags.bool, tags.null, tags.atom, tags.self], color: 'var(--syn-number)' },
  { tag: [tags.comment, tags.lineComment, tags.blockComment, tags.docComment, tags.meta], color: 'var(--syn-comment)', fontStyle: 'italic' },
  { tag: [tags.function(tags.variableName), tags.function(tags.propertyName), tags.definition(tags.variableName)], color: 'var(--syn-function)' },
  { tag: [tags.typeName, tags.className, tags.namespace, tags.propertyName, tags.attributeName], color: 'var(--syn-type)' },
  { tag: [tags.operator, tags.punctuation, tags.bracket, tags.angleBracket], color: 'var(--syn-punct)' },
  { tag: tags.invalid, color: 'var(--warn)' },
])
