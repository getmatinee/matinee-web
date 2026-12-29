// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Tests of the rate and the axis of the transfer chart

import assert from 'node:assert/strict'
import test from 'node:test'
import { megabits, rateAxisTop } from '@/lib/bandwidth'

test('bytes of a minute become a rate per second', () => {
  assert.equal(megabits(187_500_000), 25)
})

test('the axis covers the peak and halves to a round number', () => {
  for (const [peak, top] of [[0, 2], [1.9, 2], [2.1, 4], [30, 40], [40, 40], [61, 80], [101, 200], [940, 1000]]) {
    assert.equal(rateAxisTop(peak), top, `peak ${peak}`)
    assert.equal(Number.isInteger(top / 2), true)
  }
})
