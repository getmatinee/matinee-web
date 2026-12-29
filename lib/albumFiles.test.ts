// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Tests for the album order and titles of untagged files

import assert from 'node:assert/strict'
import test from 'node:test'

import { countDiscs, sortAlbumFiles, startsNewDisc, trackTitleFromFile } from '@/lib/albumFiles'

const order = (files: Array<Record<string, unknown>>) =>
  sortAlbumFiles(files as never).map((f) => (f as { id: string }).id)

test('the disc decides before the track number', () => {
  assert.deepEqual(
    order([
      { id: 'b', disc_number: 2, track_number: 1 },
      { id: 'a', disc_number: 1, track_number: 9 },
    ]),
    ['a', 'b'],
  )
})

// An explicit zero is a real track number, not a missing one
test('track number zero sorts before one', () => {
  assert.deepEqual(
    order([
      { id: 'one', track_number: 1 },
      { id: 'zero', track_number: 0 },
    ]),
    ['zero', 'one'],
  )
})

test('a file without a track number sorts last', () => {
  assert.deepEqual(
    order([
      { id: 'none', title: 'aaa' },
      { id: 'five', track_number: 5 },
    ]),
    ['five', 'none'],
  )
})

test('untagged files fall back to the path', () => {
  assert.deepEqual(
    order([
      { id: 'second', file_path: 'book/02.mp3' },
      { id: 'first', file_path: 'book/01.mp3' },
    ]),
    ['first', 'second'],
  )
})

test('sorting accepts nothing and leaves its input alone', () => {
  assert.deepEqual(sortAlbumFiles(null), [])
  assert.deepEqual(sortAlbumFiles(undefined), [])
  const input = [{ track_number: 2 }, { track_number: 1 }]
  sortAlbumFiles(input)
  assert.equal(input[0].track_number, 2)
})

test('a stored title wins over the filename', () => {
  assert.equal(trackTitleFromFile({ title: 'Chapter One', file_path: 'book/01.mp3' }), 'Chapter One')
})

test('a filename loses its extension and reads underscores as spaces', () => {
  assert.equal(trackTitleFromFile({ file_path: 'book/01_chapter_one.mp3' }), '01 chapter one')
  assert.equal(trackTitleFromFile({ file_path: 'book/01.chapter.one.mp3' }), '01.chapter.one')
  assert.equal(trackTitleFromFile({}), 'Untitled')
})

test('discs are counted and their first track marked', () => {
  const files = [{ disc_number: 1 }, { disc_number: 1 }, { disc_number: 2 }]
  assert.equal(countDiscs(files), 2)
  assert.equal(startsNewDisc(files, 0), true)
  assert.equal(startsNewDisc(files, 1), false)
  assert.equal(startsNewDisc(files, 2), true)
  assert.equal(countDiscs([{}, { disc_number: 1 }]), 1)
})
