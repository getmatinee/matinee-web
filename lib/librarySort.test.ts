// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Tests for sorting playlists and watchlists

import assert from 'node:assert/strict'
import test from 'node:test'

import { COLLECTION_SORT_OPTIONS, pinnedFirst, sortCollectionItems } from '@/lib/librarySort'

const items = [
  { name: 'Beta', created_at: '2026-01-05T10:00:00Z' },
  { name: 'alpha', created_at: '2026-03-01T10:00:00Z' },
  { name: 'Gamma', created_at: '2025-11-20T10:00:00Z' },
]

test('title ascending ignores case', () => {
  assert.deepEqual(
    sortCollectionItems(items, 'title_asc').map((i) => i.name),
    ['alpha', 'Beta', 'Gamma'],
  )
})

test('title descending reverses the alphabet', () => {
  assert.deepEqual(
    sortCollectionItems(items, 'title_desc').map((i) => i.name),
    ['Gamma', 'Beta', 'alpha'],
  )
})

test('recently added puts the newest first', () => {
  assert.deepEqual(
    sortCollectionItems(items, 'created_at_desc').map((i) => i.name),
    ['alpha', 'Beta', 'Gamma'],
  )
})

// Stored library sorts like rating_desc can leak into a collection page key and must fall back to title order
test('a value outside the subset falls back to title order', () => {
  assert.deepEqual(
    sortCollectionItems(items, 'rating_desc').map((i) => i.name),
    ['alpha', 'Beta', 'Gamma'],
  )
})

test('the collection subset offers exactly title and recently added', () => {
  assert.deepEqual(
    COLLECTION_SORT_OPTIONS.map((o) => o.value),
    ['title_asc', 'title_desc', 'created_at_desc'],
  )
})

const pinnable = [
  { name: 'Zulu', created_at: '2026-01-05T10:00:00Z', pinned: false },
  { name: 'Favorites', created_at: '2025-01-01T10:00:00Z', pinned: true },
  { name: 'alpha', created_at: '2026-03-01T10:00:00Z', pinned: false },
]

test('pinned entries stay first in loaded order while the rest sort', () => {
  assert.deepEqual(
    pinnedFirst(pinnable, (i) => i.pinned, 'title_asc').map((i) => i.name),
    ['Favorites', 'alpha', 'Zulu'],
  )
})

test('a pinned entry is never displaced by the sort value', () => {
  assert.deepEqual(
    pinnedFirst(pinnable, (i) => i.pinned, 'created_at_desc').map((i) => i.name),
    ['Favorites', 'alpha', 'Zulu'],
  )
})
