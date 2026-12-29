// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Tests for the repeat modes

import assert from 'node:assert/strict'
import test from 'node:test'

import { nextQueueIndex, nextRepeatMode, type RepeatMode } from '@/lib/queueAdvance'

test('the index that follows a finished track', () => {
  const cases: Array<{ name: string; repeat: RepeatMode; index: number; length: number; want: number | null }> = [
    { name: 'repeat off stops at the last track', repeat: 'off', index: 2, length: 3, want: null },
    { name: 'repeat off advances before the last track', repeat: 'off', index: 1, length: 3, want: 2 },
    { name: 'repeat all wraps past the last track', repeat: 'all', index: 2, length: 3, want: 0 },
    { name: 'repeat all advances in the middle', repeat: 'all', index: 0, length: 3, want: 1 },
    { name: 'repeat one plays the same track again', repeat: 'one', index: 1, length: 3, want: 1 },
    { name: 'repeat one at the end stays put', repeat: 'one', index: 2, length: 3, want: 2 },
    { name: 'repeat all on a single track lands on itself', repeat: 'all', index: 0, length: 1, want: 0 },
    { name: 'repeat off on a single track stops', repeat: 'off', index: 0, length: 1, want: null },
    { name: 'an empty queue has nothing to follow', repeat: 'all', index: 0, length: 0, want: null },
  ]
  for (const c of cases) {
    assert.equal(nextQueueIndex(c.repeat, c.index, c.length), c.want, c.name)
  }
})

test('the repeat button walks from all to one to off and back', () => {
  assert.deepEqual((['all', 'one', 'off'] as RepeatMode[]).map(nextRepeatMode), ['one', 'off', 'all'])
})
