// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Tests for the provider table

import test from 'node:test'
import assert from 'node:assert/strict'
import { METADATA_PROVIDERS, defaultProviderPriority, groupPriority, keyStatusKind, orderGroup } from '@/lib/metadataProviders'

const LIBRARY_TYPES = ['movie', 'tv', 'documentary', 'music', 'audiobooks', 'other']

test('every provider in every default ladder exists in the table', () => {
  const known = new Set(METADATA_PROVIDERS.map((provider) => provider.id))
  for (const type of LIBRARY_TYPES) {
    for (const id of defaultProviderPriority(type)) {
      assert.ok(known.has(id), `${type} ladder names unknown provider ${id}`)
    }
  }
})

test('local files come first for every library type', () => {
  for (const type of LIBRARY_TYPES) {
    assert.equal(defaultProviderPriority(type)[0], 'local')
  }
})

test('the audiobook and music ladders do not consult the video providers', () => {
  for (const type of ['music', 'audiobooks']) {
    const ladder = defaultProviderPriority(type)
    for (const id of ['tmdb', 'tvdb', 'omdb']) {
      assert.ok(!ladder.includes(id), `${type} ladder should not consult ${id}`)
    }
  }
})

test('provider ids are unique', () => {
  const ids = METADATA_PROVIDERS.map((provider) => provider.id)
  assert.equal(new Set(ids).size, ids.length)
})

test('an optional provider reports a stored key or nothing, never missing', () => {
  assert.equal(keyStatusKind({ requires_key: false, optional: true, configured: true }), 'stored')
  assert.equal(keyStatusKind({ requires_key: false, optional: true, configured: false }), 'none')
  assert.equal(keyStatusKind({ requires_key: true, optional: true, configured: false }), 'none')
})

test('a required key is configured or missing', () => {
  assert.equal(keyStatusKind({ requires_key: true, configured: true }), 'configured')
  assert.equal(keyStatusKind({ requires_key: true, configured: false }), 'missing')
})

test('a provider on the shared Matinee key says so, required or optional', () => {
  assert.equal(keyStatusKind({ requires_key: true, configured: true, default_key: true }), 'shared')
  assert.equal(keyStatusKind({ requires_key: false, optional: true, configured: true, default_key: true }), 'shared')
  assert.equal(keyStatusKind({ requires_key: true, configured: true, default_key: false }), 'configured')
})

test('without the optional flag requires_key decides alone', () => {
  assert.equal(keyStatusKind({ requires_key: false, configured: true }), 'none')
  assert.equal(keyStatusKind({ requires_key: false, configured: false }), 'none')
  assert.equal(keyStatusKind(undefined), 'none')
})

test('a new order of one group keeps the places of the others and leaves out what is off', () => {
  const order = ['local', 'tmdb', 'musicbrainz', 'tvdb', 'audiodb', 'omdb']
  assert.deepEqual(groupPriority(order, METADATA_PROVIDERS, 'tvdb'), ['tmdb', 'tvdb', 'omdb'])
  const cases: Array<{ name: string; ordered: string[]; want: string[] }> = [
    { name: 'the last one to the top', ordered: ['omdb', 'tmdb', 'tvdb'], want: ['local', 'omdb', 'musicbrainz', 'tmdb', 'audiodb', 'tvdb'] },
    { name: 'the other group', ordered: ['audiodb', 'musicbrainz'], want: ['local', 'tmdb', 'audiodb', 'tvdb', 'musicbrainz', 'omdb'] },
    { name: 'a group of one', ordered: ['local'], want: order },
    { name: 'the order it had', ordered: ['tmdb', 'tvdb', 'omdb'], want: order },
  ]
  for (const c of cases) assert.deepEqual(orderGroup(order, c.ordered), c.want, c.name)
})
