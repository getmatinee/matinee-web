// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Tests for the hold that unlocks the player controls

import assert from 'node:assert/strict'
import test from 'node:test'
import { createLongPress } from '@/lib/longPress'

test('a press shorter than the hold does not complete', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  let completed = 0
  const press = createLongPress({ holdMs: 1500, onComplete: () => completed++ })
  press.start()
  t.mock.timers.tick(1499)
  press.cancel()
  t.mock.timers.tick(5000)
  assert.equal(completed, 0)
})

test('a full hold completes once, and a late cancel changes nothing', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  let completed = 0
  const press = createLongPress({ holdMs: 1500, onComplete: () => completed++ })
  press.start()
  t.mock.timers.tick(1500)
  press.cancel()
  t.mock.timers.tick(5000)
  assert.equal(completed, 1)
})

test('a second start while held keeps the running clock', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  let completed = 0
  const press = createLongPress({ holdMs: 1500, onComplete: () => completed++ })
  press.start()
  t.mock.timers.tick(1000)
  press.start()
  t.mock.timers.tick(500)
  assert.equal(completed, 1)
})
