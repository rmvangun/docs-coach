import assert from 'node:assert/strict'
import fs from 'node:fs'
import { describe, test } from 'node:test'

const html = fs.readFileSync('src/editor.html', 'utf-8')

// Reads the CSS variables of the light palette (the first `:root` block) and
// of the dark palette (the `:root` block in the dark media query).
const palette = (block: string): Record<string, string> =>
  Object.fromEntries([...block.matchAll(/--([\w-]+):\s*(#[0-9a-f]{6})/gi)].map(match => [match[1] as string, match[2] as string]))

const light = palette(/:root \{([^}]*)\}/.exec(html)?.[1] ?? '')
const dark = palette(/prefers-color-scheme: dark\) \{\s*:root \{([^}]*)\}/.exec(html)?.[1] ?? '')

const luminance = (hex: string): number => {
  const [r = 0, g = 0, b = 0] = [1, 3, 5].map(at => {
    const value = parseInt(hex.slice(at, at + 2), 16) / 255
    return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

const contrast = (a: string, b: string): number => {
  const [high = 0, low = 0] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (high + 0.05) / (low + 0.05)
}

const MARKS = ['mark-error', 'mark-check', 'mark-suggest', 'mark-note']

// The selection has to show against the page, because a person who cannot
// see it cannot tell that a click or a drag worked. The text inside it has
// to stay readable.
for (const [name, colors] of [['light', light], ['dark', dark]] as const) {
  describe(`the ${name} palette`, () => {
    test('has the colors that the checks read', () => {
      for (const key of ['bg', 'text', 'select', 'accent', ...MARKS]) assert.ok(colors[key] !== undefined, `--${key} is missing`)
    })

    test('shows the selection against the page', () => {
      assert.ok(contrast(colors.select as string, colors.bg as string) >= 2.2)
    })

    test('keeps the text readable inside the selection', () => {
      assert.ok(contrast(colors.text as string, colors.select as string) >= 4.5)
    })

    test('shows each mark color against the page', () => {
      for (const key of MARKS) assert.ok(contrast(colors[key] as string, colors.bg as string) >= 4.5, `--${key} is too faint`)
    })

    test('gives each purpose its own color, apart from the accent', () => {
      const values = [...MARKS.map(key => colors[key]), colors.accent]
      assert.equal(new Set(values).size, values.length)
    })
  })
}

// CodeMirror measures the height of a line from its box, without the margin.
// A vertical margin on a heading line shifts every line below it, so the
// mouse maps to the wrong position and a tooltip closes under the pointer.
describe('the lines of the editor', () => {
  test('no heading line has a vertical margin', () => {
    const rules = [...html.matchAll(/\.wc-h[1-6]\s*\{([^}]*)\}/g)]
    assert.ok(rules.length > 0)
    for (const rule of rules) assert.doesNotMatch(rule[1] as string, /margin(-top|-bottom)?\s*:/)
  })
})
