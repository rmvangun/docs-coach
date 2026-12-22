// The handle between the editor and the coach column. A drag on it, or an
// arrow key while it has the focus, sets the width of the column. A double
// click gives the column its default width again. The browser keeps the
// width for the page, so a reload does not lose it.

export const MIN_SIDE = 240
export const MIN_EDITOR = 320
const KEY_STEP = 16
const STORE_KEY = 'docs-coach.side-width'

// Keeps the column between its smallest width and the width that leaves
// the editor its smallest width. In a window too narrow for the two, the
// column keeps its smallest width.
export const clampSide = (width: number, total: number): number =>
  Math.round(Math.max(MIN_SIDE, Math.min(width, total - MIN_EDITOR)))

// Returns the stored width, or null when there is none that is a width.
export const parseStored = (raw: string | null): number | null => {
  if (raw === null || !/^\d+$/.test(raw)) return null
  const width = Number(raw)
  return width >= MIN_SIDE ? width : null
}

// The browser can refuse storage, for example in a private window. The
// width then lasts until the page reloads.
const read = (): number | null => {
  try {
    return parseStored(localStorage.getItem(STORE_KEY))
  } catch {
    return null
  }
}

const write = (width: number | null): void => {
  try {
    if (width === null) localStorage.removeItem(STORE_KEY)
    else localStorage.setItem(STORE_KEY, String(width))
  } catch {
    // The width stays for this page only.
  }
}

export const resizable = (main: HTMLElement, handle: HTMLElement, side: HTMLElement): void => {
  const apply = (width: number | null): void => {
    if (width === null) main.style.removeProperty('--side')
    else main.style.setProperty('--side', `${width}px`)
    handle.setAttribute('aria-valuenow', String(Math.round(side.getBoundingClientRect().width)))
  }
  const set = (width: number): void => {
    const next = clampSide(width, main.getBoundingClientRect().width)
    apply(next)
    write(next)
  }

  handle.addEventListener('pointerdown', event => {
    if (event.button !== 0) return
    event.preventDefault()
    handle.setPointerCapture(event.pointerId)
    document.body.classList.add('resizing')
    const move = (at: PointerEvent): void => set(main.getBoundingClientRect().right - at.clientX)
    const stop = (): void => {
      document.body.classList.remove('resizing')
      handle.removeEventListener('pointermove', move)
      handle.removeEventListener('pointerup', stop)
      handle.removeEventListener('pointercancel', stop)
    }
    handle.addEventListener('pointermove', move)
    handle.addEventListener('pointerup', stop)
    handle.addEventListener('pointercancel', stop)
  })

  handle.addEventListener('keydown', event => {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return
    event.preventDefault()
    const step = event.key === 'ArrowLeft' ? KEY_STEP : -KEY_STEP
    set(side.getBoundingClientRect().width + step)
  })

  handle.addEventListener('dblclick', () => {
    apply(null)
    write(null)
  })

  handle.setAttribute('aria-valuemin', String(MIN_SIDE))
  apply(read())
}
