import { describe, expect, test } from 'claude-code/testing'

import { WORDS_MAX, addWord, isValidWord, parseWords } from '../lib/words'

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
