// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// The counts each kind of library shows in its settings

import assert from 'node:assert/strict'
import test from 'node:test'
import { libraryStatsText, type LibraryStats } from '@/lib/libraryStats'

const t = (key: string, vars?: Record<string, string>) => (vars ? `${vars.count} ${key}` : key)
const stats = (patch: Partial<LibraryStats>): LibraryStats => ({
  media_counts: {},
  episodes: 0,
  files: 0,
  media_bytes: 2048,
  trickplay: { enabled: false, eligible: 0, ready: 0, bytes: 0 },
  ...patch,
})

test('each library type names the things its pages show', () => {
  const cases: [string, Partial<LibraryStats>, string][] = [
    ['movie', { media_counts: { movie: 1200 }, files: 1300 }, '1,200 mediaType.moviesCount'],
    ['tv', { media_counts: { tv_series: 1 }, episodes: 24, files: 24 }, 'mediaType.seriesCountOne, 24 seriesDetail.episodesCount'],
    ['music', { media_counts: { music: 3 }, files: 41 }, '3 artists.albumsCount, 41 playlists.trackCount'],
    ['audiobooks', { media_counts: { audiobook: 2 }, files: 90 }, '2 audiobooks.bookCount'],
    ['other', { media_counts: { movie: 5 } }, '5 mediaType.videosCount'],
  ]
  for (const [type, patch, expected] of cases) {
    assert.equal(libraryStatsText(t, type, stats(patch), 'en-US').startsWith(`${expected}, `), true, type)
  }
})

test('a documentary library leaves out the kinds it does not hold, an empty library still says so', () => {
  assert.match(libraryStatsText(t, 'documentary', stats({ media_counts: { documentary: 4 } }), 'en-US'), /^4 mediaType\.documentariesCount, [^,]+$/)
  assert.match(libraryStatsText(t, 'movie', stats({}), 'en-US'), /^0 mediaType\.moviesCount, /)
})
