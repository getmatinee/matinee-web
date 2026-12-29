// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Tests for the pages the grid requests around an item

import assert from 'node:assert/strict'
import test from 'node:test'

import { pagesAround } from '@/lib/pageWindow'

test('an index maps to its page and the following one', () => {
  assert.deepEqual(pagesAround(0, 100, 5), [1, 2])
  assert.deepEqual(pagesAround(250, 100, 5), [3, 4])
})

test('the last page has no follower', () => {
  assert.deepEqual(pagesAround(499, 100, 5), [5])
})

test('an index past the end clamps to the last page', () => {
  assert.deepEqual(pagesAround(10000, 100, 5), [5])
})

test('a negative index or an empty list asks for nothing', () => {
  assert.deepEqual(pagesAround(-1, 100, 5), [])
  assert.deepEqual(pagesAround(0, 100, 0), [])
})
