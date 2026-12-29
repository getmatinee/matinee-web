// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Tests for the letter index of the jump bar

import assert from 'node:assert/strict'
import test from 'node:test'

import { clampJumpIndex, lettersQuery, mergeLetterIndex, needsAllPagesForLetters } from '@/lib/letterIndex'
import { buildLetterIndex, getSortLetter } from '@/lib/sortLetter'

test('the server index wins over the loaded pages and enables unloaded letters', () => {
  const loaded = buildLetterIndex([{ title: 'Alien' }, { title: 'Casino' }, null, null], getSortLetter)
  const merged = mergeLetterIndex(
    [
      { letter: 'A', index: 0 },
      { letter: 'C', index: 1 },
      { letter: 'Z', index: 3 },
    ],
    loaded,
  )
  assert.equal(merged.get('Z'), 3)
  assert.equal(merged.get('C'), 1)
  assert.equal(merged.size, 3)
})

test('without a server index the loaded pages decide', () => {
  const loaded = buildLetterIndex([{ title: 'Alien' }], getSortLetter)
  assert.equal(mergeLetterIndex(null, loaded), loaded)
  assert.equal(mergeLetterIndex([], loaded), loaded)
})

test('only title-sorted listings with a media type mapping get a letters query', () => {
  assert.deepEqual(lettersQuery('/music', { sort: 'title', order: 'asc', genre: 'Drama' }), {
    type: 'music',
    genre: 'Drama',
    sort: 'title',
    order: 'asc',
  })
  assert.deepEqual(lettersQuery('/media', { library_id: 'lib-1', sort: 'title', order: 'asc' }), {
    library_id: 'lib-1',
    sort: 'title',
    order: 'asc',
  })
  assert.deepEqual(lettersQuery('/tv', { library_id: 'lib-2', sort: 'title', order: 'asc' }), {
    listing: 'series',
    library_id: 'lib-2',
    sort: 'title',
    order: 'asc',
  })
  assert.equal(lettersQuery('/music', { sort: 'created_at', order: 'desc' }), null)
  assert.deepEqual(lettersQuery('/audiobooks', { library_id: 'lib-3', sort: 'title', order: 'asc', group: 1 }), {
    listing: 'book_series',
    library_id: 'lib-3',
    sort: 'title',
    order: 'asc',
  })
  assert.equal(lettersQuery('/audiobooks', { sort: 'created_at', order: 'desc', group: 1 }), null)
  assert.equal(lettersQuery('/music', { sort: 'title', order: 'asc', group: 1 }), null)
  assert.equal(lettersQuery('/playlists', { sort: 'title', order: 'asc' }), null)
})

test('a listing without a server index loads every page so the bar is complete', () => {
  assert.equal(needsAllPagesForLetters(true, false), true)
  assert.equal(needsAllPagesForLetters(true, true), false)
  assert.equal(needsAllPagesForLetters(false, false), false)
})

test('a jump target past the last slot is clamped and an empty listing has none', () => {
  assert.equal(clampJumpIndex(1200, 400), 399)
  assert.equal(clampJumpIndex(12, 400), 12)
  assert.equal(clampJumpIndex(0, 0), null)
  assert.equal(clampJumpIndex(undefined, 400), null)
})
