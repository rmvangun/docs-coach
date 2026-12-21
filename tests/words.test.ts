import { describe, expect, test } from 'claude-code/testing'

import { OLD_HOOKS, UNKNOWN_KIND, failureText } from '../lib/answers'
import { WORDS_MAX, addWord, addWordToFile, isValidWord, parseWords, type WordFiles } from '../lib/words'

describe('word list', () => {
  test('reads one word per line and skips comments and blank lines', async () => {
    expect(parseWords('# tools\nProxmox\n\n  Talos  \n# more\nkubectl\n')).toEqual(['Proxmox', 'Talos', 'kubectl'])
  })

  test('treats a missing file as an empty list', async () => {
    expect(parseWords('')).toEqual([])
  })

  test('skips a line that is not one word', async () => {
    expect(parseWords('two words\nok\nx\na1\nfine-word\n')).toEqual(['ok', 'fine-word'])
  })

  test('accepts only a single word of letters', async () => {
    expect(isValidWord('Proxmox')).toBe(true)
    expect(isValidWord("don't")).toBe(true)
    expect(isValidWord('well-known')).toBe(true)
    expect(isValidWord('two words')).toBe(false)
    expect(isValidWord('line\nbreak')).toBe(false)
    expect(isValidWord('# comment')).toBe(false)
    expect(isValidWord('../x')).toBe(false)
    expect(isValidWord('a')).toBe(false)
    expect(isValidWord('x'.repeat(80))).toBe(false)
    expect(isValidWord(42)).toBe(false)
  })

  test('adds a word at the end and creates the text for a new file', async () => {
    expect(addWord('', 'Proxmox')).toBe('Proxmox\n')
    expect(addWord('# tools\nTalos', 'Proxmox')).toBe('# tools\nTalos\nProxmox\n')
    expect(addWord('Talos\n', 'Proxmox')).toBe('Talos\nProxmox\n')
  })

  test('does not add a word twice, in any case, or an invalid word', async () => {
    expect(addWord('Proxmox\n', 'proxmox')).toBeUndefined()
    expect(addWord('', 'two words')).toBeUndefined()
    expect(addWord('', 'x\nevil')).toBeUndefined()
  })

  test('does not add a word to a full list, which the reader would drop', async () => {
    const full = Array.from({ length: WORDS_MAX }, (_, index) => `w${'x'.repeat(index % 7 + 1)}${'abcdefghij'[index % 10]}${'klmnopqrst'[Math.floor(index / 10) % 10]}${'uvwxyzabcd'[Math.floor(index / 100) % 10]}${'efghijklmn'[Math.floor(index / 1000) % 10]}`).join('\n')
    expect(parseWords(full).length).toBe(WORDS_MAX)
    expect(addWord(full, 'Proxmox')).toBeUndefined()
  })
})

// A file system in memory. Like `$.fs.write`, `write` creates the folders.
const memory = (start: Record<string, string> = {}): WordFiles & { files: Map<string, string>; folders: Set<string> } => {
  const files = new Map(Object.entries(start))
  const folders = new Set<string>()
  return {
    files,
    folders,
    exists: async path => files.has(path),
    read: async path => {
      const text = files.get(path)
      if (text === undefined) throw new Error(`read ${path} failed: ENOENT`)
      return text
    },
    write: async (path, text) => {
      folders.add(path.slice(0, path.lastIndexOf('/')))
      files.set(path, text)
    },
  }
}

describe('word list file', () => {
  const file = '/repo/.docs-coach/words.txt'

  test('creates the folder and the file when they do not exist', async () => {
    const fs = memory()
    expect(await addWordToFile(fs, file, 'Proxmox')).toEqual(['Proxmox'])
    expect(fs.files.get(file)).toBe('Proxmox\n')
    expect(fs.folders.has('/repo/.docs-coach')).toBe(true)
  })

  test('adds to a file that exists and keeps its comments', async () => {
    const fs = memory({ [file]: '# tools\nTalos\n' })
    expect(await addWordToFile(fs, file, 'Proxmox')).toEqual(['Talos', 'Proxmox'])
    expect(fs.files.get(file)).toBe('# tools\nTalos\nProxmox\n')
  })

  test('writes nothing for a word that is in the list', async () => {
    const fs = memory({ [file]: 'Proxmox\n' })
    expect(await addWordToFile(fs, file, 'proxmox')).toEqual(['Proxmox'])
    expect(fs.folders.size).toBe(0)
  })

  test('refuses a word that is not valid, and writes nothing', async () => {
    const fs = memory()
    await expect(addWordToFile(fs, file, 'two words')).rejects.toThrow('The word is not valid.')
    expect(fs.files.size).toBe(0)
  })
})

describe('the plugin in the session is older than the editor', () => {
  test('gives advice for a request kind that the hooks do not know', () => {
    expect(failureText(UNKNOWN_KIND)).toBe(OLD_HOOKS)
    expect(OLD_HOOKS).toContain('/reload-plugins')
  })

  test('keeps any other error of the hooks as it is', () => {
    expect(failureText('The word list is full (5000 words).')).toBe('The word list is full (5000 words).')
    expect(failureText(undefined)).toBe('The check failed.')
  })
})
