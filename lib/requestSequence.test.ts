// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Tests for dropping answers to older requests

import assert from 'node:assert/strict'
import test from 'node:test'

import { createRequestSequence } from '@/lib/requestSequence'

test('a superseded ticket is no longer current', () => {
  const seq = createRequestSequence()
  const first = seq.next()
  const second = seq.next()
  assert.equal(seq.isCurrent(first), false)
  assert.equal(seq.isCurrent(second), true)
})

test('the newest ticket stays current until another start', () => {
  const seq = createRequestSequence()
  const ticket = seq.next()
  assert.equal(seq.isCurrent(ticket), true)
  seq.next()
  assert.equal(seq.isCurrent(ticket), false)
})
