// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

import assert from 'node:assert/strict'
import test from 'node:test'
import { episodePath, libraryDetailPath } from '@/lib/mediaRoutes'

test('a genre chip presets the library filter through the query and never a stored value', () => {
  assert.equal(libraryDetailPath('lib-1', { genre: 'Science Fiction' }), '/libraries/detail?id=lib-1&genre=Science%20Fiction')
  assert.equal(libraryDetailPath('lib-1', { sort: 'created_at_desc' }), '/libraries/detail?id=lib-1&sort=created_at_desc')
  assert.equal(libraryDetailPath('lib-1'), '/libraries/detail?id=lib-1')
})

test('an episode link opens the series page and names the episode', () => {
  assert.equal(episodePath('tv_series', 'series-1', 'episode 7'), '/tv/detail?id=series-1&episode=episode%207')
})
