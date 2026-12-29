// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Tests for retries after a stream failure

import assert from 'node:assert/strict'
import test from 'node:test'

import {
  RECOVER_MAX_ATTEMPTS,
  RECOVER_WINDOW_MAX_MS,
  RECOVER_WINDOW_MS,
  recoveryStep,
} from '@/lib/audio/streamRecovery'

test('the first failure retries at once', () => {
  assert.deepEqual(recoveryStep(0, 0, 10_000), { kind: 'retry' })
})

test('a failure inside the window waits for the rest of it', () => {
  const last = 10_000
  assert.deepEqual(recoveryStep(1, last, last + 1200), { kind: 'wait', ms: RECOVER_WINDOW_MS - 1200 })
})

test('a failure right at the end of the window retries', () => {
  const last = 10_000
  assert.deepEqual(recoveryStep(1, last, last + RECOVER_WINDOW_MS), { kind: 'retry' })
})

test('the attempt budget ends in a terminal failure, even when the window is over', () => {
  const last = 10_000
  assert.deepEqual(recoveryStep(RECOVER_MAX_ATTEMPTS, last, last + RECOVER_WINDOW_MAX_MS + 1), { kind: 'give-up' })
})

test('the window is waited out before the budget is judged', () => {
  const last = 10_000
  assert.equal(recoveryStep(RECOVER_MAX_ATTEMPTS, last, last + 100).kind, 'wait')
})

test('the wait grows with the attempt count', () => {
  const last = 10_000
  assert.deepEqual(recoveryStep(3, last, last + RECOVER_WINDOW_MS + 1), { kind: 'wait', ms: 15_000 - 5001 })
})

test('the wait never exceeds the cap', () => {
  const last = 10_000
  assert.deepEqual(recoveryStep(7, last, last + 1), { kind: 'wait', ms: RECOVER_WINDOW_MAX_MS - 1 })
})

test('the ladder outlives a ninety second outage', () => {
  const last = 10_000
  let waited = 0
  for (let attempt = 1; attempt <= 7; attempt += 1) {
    const step = recoveryStep(attempt, last, last + 1)
    assert.equal(step.kind, 'wait')
    if (step.kind === 'wait') waited += step.ms
  }
  assert.ok(waited > 90_000, `waited ${waited}`)
  assert.equal(recoveryStep(7, last, last + RECOVER_WINDOW_MAX_MS).kind, 'retry')
})
