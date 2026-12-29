// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Tests for the places a dragged entry takes and for when its order is saved

import assert from 'node:assert/strict'
import { test } from 'node:test'
import { edgeScroll, startDrag } from '@/lib/dragOrder'
import { moveItem } from '@/lib/reorder'

function dragThrough(ids: string[], id: string, passes: Array<string | undefined>) {
  const drag = startDrag(id, ids)
  let order = ids
  for (const over of passes) {
    const place = drag.placeOver(order, over)
    if (place >= 0) order = moveItem(order, order.indexOf(id), place)
  }
  return { order: order.join(''), isNew: drag.isNew(order) }
}

test('a dragged entry takes the place of the one under the pointer', () => {
  const cases: Array<{ name: string; id: string; passes: Array<string | undefined>; want: string; isNew: boolean }> = [
    { name: 'one place down', id: 'a', passes: ['b'], want: 'bacd', isNew: true },
    { name: 'over several to the end', id: 'a', passes: ['b', 'a', 'c', 'd'], want: 'bcda', isNew: true },
    { name: 'straight to the top', id: 'd', passes: ['a'], want: 'dabc', isNew: true },
    { name: 'a taller entry stays under the pointer and does not swing back', id: 'a', passes: ['b', 'b', 'b'], want: 'bacd', isNew: true },
    { name: 'the pointer left the entry and comes back to it', id: 'a', passes: ['b', 'a', 'b'], want: 'abcd', isNew: false },
    { name: 'beside the list and over an entry of another list', id: 'a', passes: [undefined, 'x'], want: 'abcd', isNew: false },
    { name: 'never moved', id: 'a', passes: ['a'], want: 'abcd', isNew: false },
  ]
  for (const c of cases) {
    assert.deepEqual(dragThrough(['a', 'b', 'c', 'd'], c.id, c.passes), { order: c.want, isNew: c.isNew }, c.name)
  }
})

test('the list scrolls towards the edge the finger is near and rests in between', () => {
  assert.ok(edgeScroll(690, 100, 700) > 0)
  assert.ok(edgeScroll(110, 100, 700) < 0)
  assert.equal(edgeScroll(400, 100, 700), 0)
})
