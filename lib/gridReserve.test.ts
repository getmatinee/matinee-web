// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Tests for the height reserved for the poster grid

import assert from 'node:assert/strict'
import test from 'node:test'

import { reservedGridHeight } from '@/lib/gridReserve'

test('the reserve equals the rows the cards fill minus the trailing gap', () => {
  assert.equal(reservedGridHeight(25, { columns: 6, rowHeight: 300, gap: 20 }), 5 * 300 - 20)
  assert.equal(reservedGridHeight(6, { columns: 6, rowHeight: 300, gap: 20 }), 280)
})

test('nothing is reserved without a remembered size or cards', () => {
  assert.equal(reservedGridHeight(25, null), undefined)
  assert.equal(reservedGridHeight(0, { columns: 6, rowHeight: 300, gap: 20 }), undefined)
})
