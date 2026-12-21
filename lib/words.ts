// The word list of a repository: the file `.docs-coach/words.txt` at its
// root. It holds one word per line, and a line that starts with `#` is a
// comment. The spell checker accepts every word in it. The plugin writes
// the file only when the person clicks "Add to word list", and it adds
// one valid word at a time.

export const WORDS_FILE = '.docs-coach/words.txt'
export const WORD_MAX = 64
export const WORDS_MAX = 5000

// A word is letters and marks, with an apostrophe or a hyphen inside it.
// A digit, a space, and any other character are not allowed.
const WORD = /^\p{L}[\p{L}\p{M}]*(?:['’-][\p{L}\p{M}]+)*$/u

export const normalWord = (word: string): string => word.trim().replace(/’/g, "'")

// Gives true when `word` may go in the list.
export const isValidWord = (word: unknown): word is string => {
  if (typeof word !== 'string') return false
  const text = normalWord(word)
  return text.length >= 2 && text.length <= WORD_MAX && WORD.test(text)
}

// The words of the file text. A blank line and a comment give no word, and
// a line that is not a valid word is skipped.
export const parseWords = (text: string): string[] => {
  const words: string[] = []
  for (const line of text.split(/\r?\n/)) {
    const one = line.trim()
    if (one === '' || one.startsWith('#')) continue
    if (isValidWord(one)) words.push(normalWord(one))
    if (words.length >= WORDS_MAX) break
  }
  return words
}

// Gives the file text with `word` added at the end, or undefined when the
// word is not valid, is in the list already (the case does not matter), or
// would take the list past `WORDS_MAX` words, which the reader would drop.
export const addWord = (text: string, word: string): string | undefined => {
  if (!isValidWord(word)) return undefined
  const one = normalWord(word)
  const known = parseWords(text)
  if (known.length >= WORDS_MAX) return undefined
  if (known.some(old => old.toLowerCase() === one.toLowerCase())) return undefined
  const lead = text === '' || text.endsWith('\n') ? text : `${text}\n`
  return `${lead}${one}\n`
}

// The part of `$.fs` that `addWordToFile` uses. `write` creates the folders
// of the file as needed, as `$.fs.write` does.
export type WordFiles = {
  exists: (path: string) => Promise<boolean>
  read: (path: string) => Promise<string>
  write: (path: string, text: string) => Promise<void>
}

// Adds `word` to the word list file and gives the words of the list. A
// missing file, and the folder of a missing file, are created. It writes
// nothing when the word is in the list already. It throws when the word is
// not valid or the list is full.
export const addWordToFile = async (files: WordFiles, file: string, word: unknown): Promise<string[]> => {
  if (!isValidWord(word)) throw new Error('The word is not valid.')
  const text = (await files.exists(file)) ? await files.read(file) : ''
  const next = addWord(text, word)
  if (next === undefined && parseWords(text).length >= WORDS_MAX) throw new Error(`The word list is full (${WORDS_MAX} words).`)
  if (next !== undefined) await files.write(file, next)
  return parseWords(next ?? text)
}
