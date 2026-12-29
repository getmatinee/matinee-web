// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Tests for clamping number fields

import assert from 'node:assert/strict'
import test from 'node:test'

import { clampNumberInput, clampToRange, optionalNumber } from '@/lib/numberRange'

test('an optional number that was emptied is unset and not zero', () => {
  assert.equal(optionalNumber(''), null)
  assert.equal(optionalNumber('0'), 0)
  assert.equal(optionalNumber('2.5'), 2.5)
})

test('a value inside the range passes through untouched', () => {
  assert.equal(clampToRange(90, 50, 100), 90)
  assert.equal(clampNumberInput({ value: '4.5', min: '2', max: '10' }), 4.5)
})

test('a value past either bound lands on that bound', () => {
  assert.equal(clampToRange(700, 0, 600), 600)
  assert.equal(clampToRange(10, 50, 100), 50)
  assert.equal(clampNumberInput({ value: '3000', min: '1', max: '2000' }), 2000)
  assert.equal(clampNumberInput({ value: '-5', min: '0', max: '10080' }), 0)
})

// An emptied field parses as NaN, which must not survive into the saved blob
test('an empty or unparsable field falls back to the lower bound', () => {
  assert.equal(clampNumberInput({ value: '', min: '50', max: '100' }), 50)
  assert.equal(clampNumberInput({ value: 'abc', min: '0', max: '600' }), 0)
  assert.equal(clampNumberInput({ value: '', min: '50', max: '100' }, 90), 90)
})

test('a missing attribute leaves that side open', () => {
  assert.equal(clampNumberInput({ value: '99999', min: '0', max: '' }), 99999)
  assert.equal(clampNumberInput({ value: '-3', min: '', max: '10' }), -3)
  assert.equal(clampNumberInput({ value: '', min: '', max: '10' }), 0)
})
