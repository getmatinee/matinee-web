// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Tests for sending queued progress

import assert from 'node:assert/strict'
import test from 'node:test'
import { startProgressSync } from '@/lib/offline/progressSync'

const settle = async () => { await Promise.resolve(); await Promise.resolve() }

test('a failed flush retries without connectivity events and caps its backoff', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  let calls = 0
  let succeed = false
  const stop = startProgressSync(async () => { calls++; return succeed }, () => 'owner')
  try {
    await settle()
    assert.equal(calls, 1)
    for (const delay of [20_000, 40_000, 80_000, 160_000, 300_000, 300_000]) {
      const before: number = calls
      t.mock.timers.tick(delay - 1)
      await settle()
      assert.equal(calls, before)
      t.mock.timers.tick(1)
      await settle()
      assert.equal(calls, before + 1)
    }
    succeed = true
    t.mock.timers.tick(300_000)
    await settle()
    const before: number = calls
    t.mock.timers.tick(20_000)
    await settle()
    assert.equal(calls, before + 1)
  } finally { stop() }
})

test('a slow flush never overlaps and disposal prevents its completion scheduling more work', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  let finish!: (value: boolean) => void
  let calls = 0
  const stop = startProgressSync(() => { calls++; return new Promise((resolve) => { finish = resolve }) }, () => 'owner')
  t.mock.timers.tick(600_000)
  assert.equal(calls, 1)
  stop()
  finish(false)
  await settle()
  t.mock.timers.tick(600_000)
  assert.equal(calls, 1)
})

test('logout or an account switch stops retries and a renewed session starts immediately', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  for (const next of [null, 'other-owner']) {
    let scope: string | null = 'owner'
    let calls = 0
    const stop = startProgressSync(async () => { calls++; throw new Error('offline') }, () => scope)
    await settle()
    scope = next
    t.mock.timers.tick(20_000)
    await settle()
    assert.equal(calls, 1)
    stop()
    scope = 'owner'
    const renewed = startProgressSync(async () => { calls++; return true }, () => scope)
    await settle()
    assert.equal(calls, 2)
    renewed()
  }
})
