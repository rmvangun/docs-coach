// Renders a Mermaid block to SVG. The page loads `mermaid.js` from the
// server on the first render, so a draft with no Mermaid block never pays
// for it. Rendering
// reads the source and returns text; it never touches the document.

import { importAsset } from './chunks'

export type Theme = 'light' | 'dark'

// The page colors that the diagram takes, read from the CSS variables.
export type Palette = { bg: string; surface: string; text: string; muted: string; line: string; accent: string; font: string }

export type Outcome = { isOk: true; svg: string } | { isOk: false; error: string }

// The part of the `mermaid` API that the editor uses.
export type MermaidApi = {
  initialize(config: Record<string, unknown>): void
  parse(source: string): Promise<unknown>
  render(id: string, source: string): Promise<{ svg: string }>
}

export const loadMermaid = async (): Promise<MermaidApi> => ((await importAsset('mermaid.js')) as { default: MermaidApi }).default

// Gives the one-line error to show under the source.
export const shortError = (error: unknown): string => {
  const text = error instanceof Error ? error.message : String(error)
  const first = text.split('\n').find(line => line.trim() !== '') ?? ''
  const one = first.replace(/\s+/g, ' ').trim()
  const message = one === '' ? 'The diagram has an error.' : one
  return message.length > 120 ? `${message.slice(0, 117)}...` : message
}

export const configFor = (theme: Theme, palette: Palette): Record<string, unknown> => ({
  startOnLoad: false,
  securityLevel: 'strict',
  theme: 'base',
  fontFamily: palette.font,
  themeVariables: {
    darkMode: theme === 'dark',
    background: palette.bg,
    fontFamily: palette.font,
    primaryColor: palette.surface,
    primaryTextColor: palette.text,
    primaryBorderColor: palette.accent,
    secondaryColor: palette.surface,
    tertiaryColor: palette.bg,
    lineColor: palette.muted,
    textColor: palette.text,
    mainBkg: palette.surface,
    nodeBorder: palette.accent,
    clusterBkg: palette.bg,
    clusterBorder: palette.line,
    edgeLabelBackground: palette.bg,
    noteBkgColor: palette.surface,
    noteTextColor: palette.text,
    noteBorderColor: palette.line,
    actorBkg: palette.surface,
    actorBorder: palette.accent,
    actorTextColor: palette.text,
    signalColor: palette.muted,
    signalTextColor: palette.text,
  },
})

let loaded: Promise<MermaidApi> | undefined
// Mermaid keeps global state, so renders run one at a time.
let queue: Promise<unknown> = Promise.resolve()
let counter = 0
const cache = new Map<string, Promise<Outcome>>()

export const clearDiagramCache = (): void => {
  cache.clear()
}

// Renders `source`. `load` is for a test; the page loads the chunk.
export const renderDiagram = (
  source: string,
  theme: Theme,
  palette: Palette,
  load: () => Promise<MermaidApi> = () => (loaded ??= loadMermaid()),
): Promise<Outcome> => {
  if (source.trim() === '') return Promise.resolve({ isOk: false, error: 'The diagram is empty.' })
  const job = queue.then(async (): Promise<Outcome> => {
    try {
      const mermaid = await load()
      mermaid.initialize(configFor(theme, palette))
      await mermaid.parse(source)
      counter += 1
      const id = `wc-diagram-${counter}`
      try {
        const { svg } = await mermaid.render(id, source)
        return { isOk: true, svg }
      } finally {
        // A failed render can leave its work element in the page.
        if (typeof document !== 'undefined') document.getElementById(id)?.remove()
        if (typeof document !== 'undefined') document.getElementById(`d${id}`)?.remove()
      }
    } catch (error) {
      return { isOk: false, error: shortError(error) }
    }
  })
  queue = job
  return job
}

// The form that the widgets use. It keeps the result by theme and source,
// so that a widget that the editor builds again does not render again.
export const diagramFor = (source: string, theme: Theme, palette: Palette): Promise<Outcome> => {
  const key = `${theme}\u0000${source}`
  const hit = cache.get(key)
  if (hit !== undefined) return hit
  const job = renderDiagram(source, theme, palette)
  cache.set(key, job)
  return job
}
