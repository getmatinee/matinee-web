// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Tests for moving one entry of a manually ordered list

import assert from 'node:assert/strict'
import { test } from 'node:test'
import { moveItem } from '@/lib/reorder'

test('an entry moves to its new place and the others close the gap', () => {
  const cases: Array<{ name: string; from: number; to: number; want: string }> = [
    { name: 'one step up', from: 2, to: 1, want: 'acbd' },
    { name: 'one step down', from: 1, to: 2, want: 'acbd' },
    { name: 'to the top', from: 3, to: 0, want: 'dabc' },
    { name: 'to the end', from: 0, to: 3, want: 'bcda' },
    { name: 'the place it already has', from: 2, to: 2, want: 'abcd' },
    { name: 'above the first place', from: 0, to: -1, want: 'abcd' },
    { name: 'below the last place', from: 3, to: 4, want: 'abcd' },
    { name: 'an entry that is not there', from: 9, to: 0, want: 'abcd' },
  ]
  const items = ['a', 'b', 'c', 'd']
  for (const c of cases) {
    assert.equal(moveItem(items, c.from, c.to).join(''), c.want, c.name)
  }
  assert.deepEqual(items, ['a', 'b', 'c', 'd'], 'the list handed in is left as it was')
})
