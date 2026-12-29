// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

import assert from 'node:assert/strict'
import test from 'node:test'
import { appendJobLog } from '@/lib/jobLog'

const loaded = { text: 'a\nb\n', entries: 2 }

test('a frame that starts where the log ends is appended', () => {
  assert.deepEqual(appendJobLog(loaded, { from: 2, entries: ['c\n'] }), { text: 'a\nb\nc\n', entries: 3 })
})

test('a frame the loaded log already covers changes nothing', () => {
  assert.equal(appendJobLog(loaded, { from: 0, entries: ['a\n', 'b\n'] }), loaded)
})

test('a frame that overlaps the loaded log adds only the entries after it', () => {
  assert.deepEqual(appendJobLog(loaded, { from: 1, entries: ['b\n', 'c\n', 'd\n'] }), { text: 'a\nb\nc\nd\n', entries: 4 })
})

test('a frame after a dropped one asks for the log again', () => {
  assert.equal(appendJobLog(loaded, { from: 3, entries: ['d\n'] }), null)
})
