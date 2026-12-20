// The edit gate. Text MUST come from Ryan's own keys. The gate accepts a
// key event that holds one character, and a burst of keys no faster than
// typing. It rejects an event that holds more than one character (a
// paste, or text that an app inserts at once) and a burst faster than
// typing (a paste that arrives as one key per character).

export type GateConfig = {
  // The most character keys that can arrive inside `burstMs`. One more
  // key inside that time is a burst that is faster than typing.
  burstKeys: number
  burstMs: number
  // After a burst, the gate rejects every key until no key comes for this
  // long. This keeps the tail of a long paste out.
  lockMs: number
}

export const GATE: GateConfig = { burstKeys: 3, burstMs: 20, lockMs: 60 }

export type GateState = {
  // The times of the character keys that the gate accepted most recently.
  recent: number[]
  // The time of the last key, accepted or not.
  lastKey: number
  // Keys before this time are rejected.
  lockedUntil: number
}

export const startGate = (): GateState => ({
  recent: [],
  lastKey: -Infinity,
  lockedUntil: -Infinity,
})

export type GateVerdict =
  | { isAccepted: true; state: GateState }
  | {
      isAccepted: false
      state: GateState
      reason: 'multi' | 'burst'
      // How many characters that the gate accepted just before this key
      // belong to the same burst. The editor removes them.
      undo: number
    }

// Names of keys that are not text. Any other key event is text.
export const SPECIAL_KEYS = new Set([
  'up',
  'down',
  'left',
  'right',
  'return',
  'enter',
  'tab',
  'backspace',
  'delete',
  'pageup',
  'pagedown',
  'home',
  'end',
  'escape',
  'insert',
  'space',
])

// True when `key` names a special key and holds no text.
export const isSpecial = (key: string): boolean => SPECIAL_KEYS.has(key)

// Gives the count of characters (code points) in `key`.
export const charCount = (key: string): number => Array.from(key).length

// Judges one key that inserts text: a character, `return`, or `space`.
// `now` is the editor's clock in milliseconds.
export const judge = (
  config: GateConfig,
  state: GateState,
  key: string,
  now: number,
): GateVerdict => {
  const lastKey = now
  if (now < state.lockedUntil) {
    return {
      isAccepted: false,
      reason: 'burst',
      undo: 0,
      state: { ...state, lastKey, lockedUntil: now + config.lockMs },
    }
  }
  if (!isSpecial(key) && charCount(key) > 1) {
    return {
      isAccepted: false,
      reason: 'multi',
      undo: 0,
      state: { recent: [], lastKey, lockedUntil: now + config.lockMs },
    }
  }
  const recent = state.recent.filter(at => now - at <= config.burstMs)
  if (recent.length >= config.burstKeys) {
    return {
      isAccepted: false,
      reason: 'burst',
      undo: recent.length,
      state: { recent: [], lastKey, lockedUntil: now + config.lockMs },
    }
  }
  return {
    isAccepted: true,
    state: { recent: [...recent, now], lastKey, lockedUntil: state.lockedUntil },
  }
}
