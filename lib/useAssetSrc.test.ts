// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Tests for retries of a failed picture

import test from 'node:test'
import assert from 'node:assert/strict'

import { assetErrorAction } from '@/lib/useAssetSrc'

test('a token that changed since the url was built is worth one retry', () => {
  assert.equal(assetErrorAction('pinned', 'refreshed'), 'refreshed')
})

test('an unchanged token means the artwork is gone, not the token', () => {
  assert.equal(assetErrorAction('pinned', 'pinned'), 'fail')
})

test('an expired token with its renewal still in flight waits for the new one instead of giving up', () => {
  assert.equal(assetErrorAction('pinned', null), 'wait')
})

test('an image that never held a token has nothing to wait for', () => {
  assert.equal(assetErrorAction(null, null), 'fail')
  assert.equal(assetErrorAction(null, ''), 'fail')
})
