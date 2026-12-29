// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Tests for where an audiobook continues

import assert from 'node:assert/strict'
import test from 'node:test'

import { audiobookResumePoint, chapterStartTime } from '@/lib/audiobookResume'

const files = [{ id: 'ch1' }, { id: 'ch2' }, { id: 'ch3' }]

test('a book never played starts at the first chapter from zero', () => {
  assert.deepEqual(audiobookResumePoint(files, {}), { fileId: 'ch1', startTime: 0, resuming: false })
})

test('a chapter left half way resumes exactly there', () => {
  const states = { ch1: { watched: false, current_time_seconds: 421 } }
  assert.deepEqual(audiobookResumePoint(files, states), { fileId: 'ch1', startTime: 421, resuming: true })
})

test('a watched chapter hands over to the next one', () => {
  const states = {
    ch1: { watched: true, current_time_seconds: 1800 },
    ch2: { watched: false },
  }
  assert.deepEqual(audiobookResumePoint(files, states), { fileId: 'ch2', startTime: 0, resuming: true })
})

test('a fully watched book starts over at the first chapter', () => {
  const states = {
    ch1: { watched: true, current_time_seconds: 1800 },
    ch2: { watched: true, current_time_seconds: 1700 },
    ch3: { watched: true, current_time_seconds: 1600 },
  }
  assert.deepEqual(audiobookResumePoint(files, states), { fileId: 'ch1', startTime: 0, resuming: false })
})

test('a book without files has nothing to play', () => {
  assert.deepEqual(audiobookResumePoint([], {}), { fileId: null, startTime: 0, resuming: false })
})

test('a watched chapter restarts from zero, an unwatched one keeps its position', () => {
  assert.equal(chapterStartTime({ watched: true, current_time_seconds: 900 }), 0)
  assert.equal(chapterStartTime({ watched: false, current_time_seconds: 900 }), 900)
  assert.equal(chapterStartTime(undefined), 0)
})
