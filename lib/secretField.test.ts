// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Tests for secret inputs

import assert from 'node:assert/strict'
import test from 'node:test'

import { canTestSecret, nextSecretValue, secretFieldView } from '@/lib/secretField'

test('an untouched stored secret shows the dots, the badge and the clear button', () => {
  assert.deepEqual(secretFieldView(true, '', true), { dots: true, badge: true, reveal: false, clear: true })
})

test('without a clear handler the stored state has no clear button', () => {
  assert.deepEqual(secretFieldView(true, '', false), { dots: true, badge: true, reveal: false, clear: false })
})

test('typing over a stored secret hides everything but the reveal toggle', () => {
  assert.deepEqual(secretFieldView(true, 'new-key', true), { dots: false, badge: false, reveal: true, clear: false })
})

test('an empty field with nothing stored shows only its own placeholder', () => {
  assert.deepEqual(secretFieldView(false, '', true), { dots: false, badge: false, reveal: false, clear: false })
})

test('a fresh secret gets the reveal toggle while it is typed', () => {
  assert.deepEqual(secretFieldView(false, 'abc', false), { dots: false, badge: false, reveal: true, clear: false })
})

test('erasing a replacement restores the mask the server sent', () => {
  assert.equal(nextSecretValue('', '********'), '********')
})

test('typed text and an erased fresh field pass through', () => {
  assert.equal(nextSecretValue('new', '********'), 'new')
  assert.equal(nextSecretValue('', ''), '')
  assert.equal(nextSecretValue('', undefined), '')
  assert.equal(nextSecretValue('', null), '')
})

test('a typed key is testable whether or not the server already has one', () => {
  assert.equal(canTestSecret('abc', false), true)
  assert.equal(canTestSecret('abc', true), true)
})

test('an untouched stored secret is testable and an empty fresh field is not', () => {
  assert.equal(canTestSecret('********', true), true)
  assert.equal(canTestSecret(undefined, true), true)
  assert.equal(canTestSecret('', true), true)
  assert.equal(canTestSecret('', false), false)
  assert.equal(canTestSecret(undefined, false), false)
})

test('a pending clear leaves nothing to test', () => {
  assert.equal(canTestSecret(null, true), false)
  assert.equal(canTestSecret(null, false), false)
})
