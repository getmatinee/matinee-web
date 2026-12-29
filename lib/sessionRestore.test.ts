// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Tests for restoring a stored session at start

import assert from 'node:assert/strict'
import test from 'node:test'

import { sessionRestoreOutcome } from '@/lib/sessionRestore'
import { isServerRefusal } from '@/lib/apiError'

const scope = '["https://host","user"]'

test('a stored token without a session identity is cleared whether the fetch worked or not', () => {
  assert.equal(sessionRestoreOutcome(null, null, true, null), 'clear')
  assert.equal(sessionRestoreOutcome(null, null, true, { status: 401, fromServer: true }), 'clear')
  assert.equal(sessionRestoreOutcome(null, null, true, { status: null, fromServer: false }), 'clear')
})

test('nothing happens once the token is gone or a login replaced the session meanwhile', () => {
  assert.equal(sessionRestoreOutcome(null, null, false, { status: 401, fromServer: true }), 'ignore')
  assert.equal(sessionRestoreOutcome(null, scope, true, { status: 401, fromServer: true }), 'ignore')
  assert.equal(sessionRestoreOutcome(scope, '["https://host","other"]', true, null), 'ignore')
  assert.equal(sessionRestoreOutcome(scope, scope, false, { status: 500, fromServer: true }), 'ignore')
})

test('a working or unreachable server keeps the session, a refused token drops it', () => {
  assert.equal(sessionRestoreOutcome(scope, scope, true, null), 'restore')
  for (const status of [null, 429, 500, 503]) {
    assert.equal(sessionRestoreOutcome(scope, scope, true, { status, fromServer: status != null }), 'restore', `status ${status}`)
  }
  for (const status of [400, 401, 403, 404]) {
    assert.equal(sessionRestoreOutcome(scope, scope, true, { status, fromServer: true }), 'clear', `status ${status}`)
  }
})

test('a proxy page in front of a stopped server keeps the session and its downloads', () => {
  for (const status of [401, 403, 404, 502]) {
    assert.equal(sessionRestoreOutcome(scope, scope, true, { status, fromServer: false }), 'restore', `status ${status}`)
  }
})

test('only a JSON error body counts as a refusal from Matinee', () => {
  assert.equal(isServerRefusal({ response: { status: 401, data: { error: 'Invalid token' } } }), true)
  assert.equal(isServerRefusal({ response: { status: 404, data: '404 page not found' } }), false)
  assert.equal(isServerRefusal({ response: { status: 403, data: '<html>Access denied</html>' } }), false)
  assert.equal(isServerRefusal(new Error('Network Error')), false)
})
