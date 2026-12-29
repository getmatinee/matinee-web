// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Tests for network events during a reachability check

import assert from 'node:assert/strict'
import test from 'node:test'
import { serialCheck } from '@/lib/offline/reachabilityCheck'

test('a request during a running check runs the check once more afterwards', async () => {
  const answers = [false, true]
  const seen: boolean[] = []
  let release!: () => void
  let calls = 0
  const check = serialCheck(async () => {
    calls++
    if (calls === 1) await new Promise<void>((resolve) => { release = resolve })
    seen.push(answers[calls - 1])
  })
  const first = check()
  const second = check()
  const third = check()
  release()
  await Promise.all([first, second, third])
  assert.equal(calls, 2)
  assert.deepEqual(seen, [false, true])
})

test('checks that do not overlap each run once', async () => {
  let calls = 0
  const check = serialCheck(async () => { calls++ })
  await check()
  await check()
  assert.equal(calls, 2)
})
