// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

import assert from 'node:assert/strict'
import test from 'node:test'
import { reloadAfterWait, resolveBootStatus, statusRetryDelayMs } from '@/lib/bootStatus'

test('the browser reloads once the server answers after a wait, the phone app and a first-try answer do not', () => {
  assert.equal(reloadAfterWait(1, false), true)
  assert.equal(reloadAfterWait(3, false), true)
  assert.equal(reloadAfterWait(0, false), false)
  assert.equal(reloadAfterWait(2, true), false)
})

test('a failed status answer makes the browser wait instead of offering the setup form', () => {
  assert.deepEqual(resolveBootStatus(null, false), { kind: 'wait' })
})

test('the phone app carries on without a server, since it has its downloads', () => {
  assert.deepEqual(resolveBootStatus(null, true), { kind: 'offline' })
})

test('only an answer decides between setup and sign-in', () => {
  assert.deepEqual(resolveBootStatus({ needs_setup: true }, false), { kind: 'ready', needsSetup: true })
  assert.deepEqual(resolveBootStatus({ needs_setup: false }, true), { kind: 'ready', needsSetup: false })
  assert.deepEqual(resolveBootStatus({}, false), { kind: 'ready', needsSetup: false })
})

test('retries start quickly and settle at ten seconds', () => {
  assert.deepEqual([1, 2, 3, 5, 9].map(statusRetryDelayMs), [2000, 4000, 6000, 10000, 10000])
  assert.equal(statusRetryDelayMs(0), 2000)
})
