// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Tests for masked secrets sent by the server

import assert from 'node:assert/strict'
import test from 'node:test'

import { SECRET_MASK, isMaskedSecret } from '@/lib/maskedSecret'

test('the eight asterisk constant is the stored marker', () => {
  assert.equal(SECRET_MASK, '********')
  assert.equal(isMaskedSecret(SECRET_MASK), true)
})

// null is the clear request on the wire and must never be mistaken for keep
test('empty, null and every other value are not masks', () => {
  assert.equal(isMaskedSecret(''), false)
  assert.equal(isMaskedSecret(null), false)
  assert.equal(isMaskedSecret(undefined), false)
  assert.equal(isMaskedSecret('sk-live-1234'), false)
  assert.equal(isMaskedSecret('a*b'), false)
  assert.equal(isMaskedSecret('***'), false)
  assert.equal(isMaskedSecret('****'), false)
  assert.equal(isMaskedSecret('ab****cd'), false)
})
