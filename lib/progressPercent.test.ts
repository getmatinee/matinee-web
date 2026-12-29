// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Tests for the progress bar of a card

import assert from 'node:assert/strict'
import test from 'node:test'

import { progressPercent } from '@/lib/progressPercent'

test('the progress bar share', async (t) => {
  const cases: { name: string; state?: Parameters<typeof progressPercent>[0]; want: number }[] = [
    { name: 'no state draws nothing', state: undefined, want: 0 },
    { name: 'the server percent wins over the position', state: { progress_percent: 40, current_time_seconds: 10, duration_seconds: 100 }, want: 40 },
    { name: 'the server percent is capped at 100', state: { progress_percent: 130 }, want: 100 },
    { name: 'a zero server percent falls back to the position', state: { progress_percent: 0, current_time_seconds: 25, duration_seconds: 100 }, want: 25 },
    { name: 'a negative position draws nothing', state: { current_time_seconds: -5, duration_seconds: 100 }, want: 0 },
    { name: 'an unknown duration draws nothing', state: { current_time_seconds: 50 }, want: 0 },
    { name: 'a position past the end is capped at 100', state: { current_time_seconds: 120, duration_seconds: 100 }, want: 100 },
  ]
  for (const c of cases) {
    await t.test(c.name, () => assert.equal(progressPercent(c.state), c.want))
  }
})
