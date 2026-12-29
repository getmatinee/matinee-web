// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Search requests preserve spelling and keep result limits distinct from matching

import assert from 'node:assert/strict'
import test from 'node:test'
import { registerHooks } from 'node:module'

const requests: Array<{ path: string; options: { params: Record<string, unknown> } }> = []
Object.assign(globalThis, { searchTestApi: {
  get: async (path: string, options: { params: Record<string, unknown> }) => {
    requests.push({ path, options })
    return { data: {
      media: [], episodes: [{ id: 'episode', media_id: 'series', episode_title: 'Video' }], tracks: [{ media_file_id: 'song', track_title: 'Straße', album_id: 'album', album_title: 'Album' }],
      has_more: { media: false, tracks: true, artists: false, people: false }, limits: { media: 30, tracks: 20 },
    } }
  },
} })
const hooks = registerHooks({
  resolve(specifier, context, next) {
    if (specifier === '@/lib/api' && context.parentURL?.endsWith('/search.ts')) {
      return { url: 'data:text/javascript,export const api=globalThis.searchTestApi', shortCircuit: true }
    }
    return next(specifier, context)
  },
})
const searchModule = import('@/lib/search').finally(() => hooks.deregister())

test('playlist search requests albums and tracks without rewriting Unicode spelling', async () => {
  const { searchLibrary, hasMoreSearchResults } = await searchModule
  const results = await searchLibrary('Straße Édith', { limit: 30, types: ['music'], groups: ['media', 'tracks'] })
  assert.deepEqual(requests.at(-1), { path: '/search', options: { params: {
    q: 'Straße Édith', limit: 30, types: 'music', groups: 'media,tracks',
  } } })
  assert.equal(results.tracks[0].media_file_id, 'song')
  assert.equal(results.episodes[0].episode_title, 'Video')
  assert.equal(results.limits?.tracks, 20)
  assert.equal(hasMoreSearchResults(results), true)
})

test('an exact result cap does not imply that more results exist', async () => {
  const { hasMoreSearchResults, EMPTY_SEARCH } = await searchModule
  assert.equal(hasMoreSearchResults({ ...EMPTY_SEARCH, limits: { tracks: 20 }, hasMore: { tracks: false } }), false)
  assert.equal(hasMoreSearchResults(EMPTY_SEARCH), false)
})
