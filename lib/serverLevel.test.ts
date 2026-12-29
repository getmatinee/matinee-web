// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Tests for the API level warning

import assert from 'node:assert/strict'
import test from 'node:test'
import { SUPPORTED_API_LEVEL } from '@/lib/api'
import { isAppOutdated, isServerOutdated } from '@/lib/serverLevel'

test('a server above the app level marks the app outdated, and only that side', () => {
  assert.equal(isAppOutdated(SUPPORTED_API_LEVEL + 1), true)
  assert.equal(isServerOutdated(SUPPORTED_API_LEVEL + 1), false)
  assert.equal(isAppOutdated(SUPPORTED_API_LEVEL - 1), false)
  assert.equal(isServerOutdated(SUPPORTED_API_LEVEL - 1), true)
})

test('a matching or unknown level warns about neither side', () => {
  for (const level of [SUPPORTED_API_LEVEL, null]) {
    assert.equal(isAppOutdated(level), false)
    assert.equal(isServerOutdated(level), false)
  }
})
