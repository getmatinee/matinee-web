// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Tests for chapter keys and chapters across parts

import assert from 'node:assert/strict'
import test from 'node:test'

import {
  chapterIndexAt,
  chapterTitle,
  nextChapterStart,
  parseChapters,
  previousChapterStart,
  timelineChapters,
  type Chapter,
} from '@/lib/chapters'

const film: Chapter[] = [
  { start: 0, end: 300, title: 'Opening' },
  { start: 300, end: 900, title: '' },
  { start: 900, end: 1500, title: 'Finale' },
]

test('an answer with broken entries keeps only the chapters a seek bar can place', () => {
  const parsed = parseChapters([
    { start: 0, end: 60, title: ' Intro ' },
    { start: 60, end: 60, title: 'Empty' },
    { start: 'x', end: 90 },
    { start: 90, end: 120 },
  ])
  assert.deepEqual(parsed, [
    { start: 0, end: 60, title: 'Intro' },
    { start: 90, end: 120, title: '' },
  ])
  assert.deepEqual(parseChapters(undefined), [])
})

test('the chapters of a later part move by the runtime of the parts before it', () => {
  const chapters = timelineChapters([
    { fileId: 'b', offset: 3000, chapters: [{ start: 0, end: 1000, title: 'Part two' }] },
    { fileId: 'a', offset: 0, chapters: [{ start: 0, end: 3000, title: 'Part one' }] },
  ])
  assert.deepEqual(
    chapters.map(({ start, end, fileId, localStart }) => ({ start, end, fileId, localStart })),
    [
      { start: 0, end: 3000, fileId: 'a', localStart: 0 },
      { start: 3000, end: 4000, fileId: 'b', localStart: 0 },
    ],
  )
})

test('a single chapter spanning the file draws no marks and offers no list', () => {
  assert.deepEqual(timelineChapters([{ fileId: 'a', offset: 0, chapters: [{ start: 0, end: 100, title: '' }] }]), [])
})

const jumps: Array<{ name: string; time: number; next: number | null; previous: number | null; index: number }> = [
  { name: 'inside the first chapter the previous key restarts it', time: 120, next: 300, previous: 0, index: 0 },
  { name: 'just after a chapter starts the previous key goes one chapter back', time: 301, next: 900, previous: 0, index: 1 },
  { name: 'well into a chapter the previous key restarts it', time: 600, next: 900, previous: 300, index: 1 },
  { name: 'right on a start the next key skips to the following chapter', time: 300, next: 900, previous: 0, index: 1 },
  { name: 'in the last chapter there is nothing next', time: 1000, next: null, previous: 900, index: 2 },
]

for (const jump of jumps) {
  test(jump.name, () => {
    assert.equal(nextChapterStart(film, jump.time), jump.next)
    assert.equal(previousChapterStart(film, jump.time), jump.previous)
    assert.equal(chapterIndexAt(film, jump.time), jump.index)
  })
}

test('an unnamed chapter is numbered from one', () => {
  const numbered = (n: number) => `Chapter ${n}`
  assert.equal(chapterTitle(film, 0, numbered), 'Opening')
  assert.equal(chapterTitle(film, 1, numbered), 'Chapter 2')
})
