import assert from 'node:assert/strict'
import { describe, test } from 'node:test'

import { MIN_EDITOR, MIN_SIDE, clampSide, parseStored } from '../src/editor/resize'

describe('the width of the coach column', () => {
  test('keeps a width that fits', () => {
    assert.equal(clampSide(400, 1200), 400)
  })

  test('does not go below the smallest width', () => {
    assert.equal(clampSide(10, 1200), MIN_SIDE)
  })

  test('leaves the editor its smallest width', () => {
    assert.equal(clampSide(1100, 1200), 1200 - MIN_EDITOR)
  })

  test('keeps the smallest width in a narrow window', () => {
    assert.equal(clampSide(400, 300), MIN_SIDE)
  })

  test('is a whole number of pixels', () => {
    assert.equal(clampSide(400.6, 1200), 401)
  })
})

describe('the stored width', () => {
  test('reads a width', () => {
    assert.equal(parseStored('480'), 480)
  })

  test('refuses a value that is not a width', () => {
    for (const raw of [null, '', 'wide', '48px', '-300', '12']) assert.equal(parseStored(raw), null)
  })
})
