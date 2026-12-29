// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Tests for the order of playlist rows and for the body that stores a new one

import assert from 'node:assert/strict'
import { test } from 'node:test'
import { mergePlaylistRows, playlistOrderEntries, withRowPositions } from '@/lib/playlistRows'
import { moveItem } from '@/lib/reorder'

const track = (id: string, position?: number, unavailable = false) => ({ media_file_id: id, position, unavailable })
const ghost = (id: string, position: number) => ({ id, position })

const labels = (rows: ReturnType<typeof mergePlaylistRows<ReturnType<typeof track>, ReturnType<typeof ghost>>>) =>
  rows.map((row) => (row.kind === 'ghost' ? `ghost ${row.ghost.id}` : `${row.kind} ${row.track.media_file_id}`)).join(', ')

test('rows stand in position order and a track stands before a ghost at the same position', () => {
  const rows = mergePlaylistRows([track('a', 0), track('b', 4), track('c', 9, true)], [ghost('g1', 4), ghost('g2', 2)])
  assert.equal(labels(rows), 'track a, ghost g2, track b, ghost g1, gone c')
})

test('a track without a position takes its place in the list', () => {
  assert.equal(labels(mergePlaylistRows([track('a'), track('b')], [ghost('g', 1)])), 'track a, track b, ghost g')
})

test('the queue index counts playable tracks only', () => {
  const rows = mergePlaylistRows([track('a', 0), track('gone', 1, true), track('b', 2)], [ghost('g', 1)])
  const indexes = rows.map((row) => (row.kind === 'track' ? row.queueIndex : null))
  assert.deepEqual(indexes, [0, null, null, 1])
})

test('a new order is stored as the ids of every row, each by its kind', () => {
  const rows = mergePlaylistRows([track('a', 0), track('b', 1, true)], [ghost('g', 2)])
  assert.deepEqual(playlistOrderEntries(moveItem(rows, 2, 0)), [{ ghost_id: 'g' }, { track_id: 'a' }, { track_id: 'b' }])
})

test('rows that were reordered merge back in their new order', () => {
  const rows = mergePlaylistRows([track('a', 0), track('b', 5), track('c', 9)], [ghost('g', 5)])
  const moved = moveItem(rows, 3, 0)
  const { tracks, ghosts } = withRowPositions(moved)
  assert.equal(labels(mergePlaylistRows(tracks, ghosts)), labels(moved))
  assert.equal(labels(moved), 'track c, track a, track b, ghost g')
})
