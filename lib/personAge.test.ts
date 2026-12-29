// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

import assert from 'node:assert/strict'
import test from 'node:test'
import { ageOn } from '@/lib/personAge'

test('the age counts whole years up to the day of death or today', () => {
  assert.equal(ageOn('1970-07-30', undefined, new Date('2026-09-15T00:00:00Z')), 56)
  assert.equal(ageOn('1970-07-30', undefined, new Date('2026-07-29T00:00:00Z')), 55)
  assert.equal(ageOn('1970-07-30', '2020-05-12'), 49)
  assert.equal(ageOn('not a date'), null)
})
