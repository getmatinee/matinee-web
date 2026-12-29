// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Tests for the letters of the jump bar

import assert from 'node:assert/strict'
import test from 'node:test'

import { buildLetterIndex, getSortLetter } from '@/lib/sortLetter'

test('letters after an unloaded slot still map to their first index', () => {
  const items = [{ title: 'Alien' }, null, null, { title: 'Casino' }, { title: 'Chinatown' }]
  const index = buildLetterIndex(items, getSortLetter)
  assert.equal(index.get('A'), 0)
  assert.equal(index.get('C'), 3)
  assert.equal(index.has('B'), false)
})

test('the first occurrence wins and articles are ignored', () => {
  const items = [{ title: 'The Matrix' }, { title: 'Memento' }]
  const index = buildLetterIndex(items, getSortLetter)
  assert.equal(index.get('M'), 0)
})

test('an all empty list yields no letters', () => {
  assert.equal(buildLetterIndex([null, null], getSortLetter).size, 0)
})
