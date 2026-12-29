// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Tests for how often an offline app looks for the server

import assert from 'node:assert/strict'
import test from 'node:test'
import { nextProbeDelay } from '@/lib/offline/probeDelay'

test('an offline app asks again soon and then every 30 seconds', () => {
  assert.deepEqual([0, 1, 2, 3, 4, 50].map(nextProbeDelay), [2000, 5000, 10000, 20000, 30000, 30000])
})
