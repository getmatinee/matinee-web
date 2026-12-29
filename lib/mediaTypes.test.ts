// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Tests for square covers, library type labels and library statistics

import assert from 'node:assert/strict'
import test from 'node:test'

import { isAudioLibrary, isAudioType, libraryContents, libraryTypeLabelKey } from '@/lib/mediaTypes'
import { coverAspect, isSquareType, libraryCoverAspect } from '@/lib/posterLayout'

test('audio media types are square', () => {
  assert.equal(isSquareType('music'), true)
  assert.equal(isSquareType('audiobook'), true)
})

test('the audiobooks library type is square too', () => {
  assert.equal(isSquareType('audiobooks'), true)
  assert.equal(isAudioLibrary('audiobooks'), true)
  assert.equal(isAudioType('audiobooks'), false)
})

test('video kinds keep the poster shape', () => {
  for (const kind of ['movie', 'tv', 'tv_series', 'documentary', 'documentary_series', 'other', undefined]) {
    assert.equal(isSquareType(kind), false)
  }
})

test('a series is square only when its plugin library delivers square covers', () => {
  assert.equal(coverAspect({ media_type: 'tv_series', square_poster: true }), 'square')
  assert.equal(coverAspect({ media_type: 'tv_series' }), 'poster')
  assert.equal(coverAspect({ media_type: 'music' }), 'square')
  assert.equal(libraryCoverAspect({ library_type: 'tv', square_posters: true }), 'square')
  assert.equal(libraryCoverAspect({ library_type: 'tv' }), 'poster')
  assert.equal(libraryCoverAspect(null), 'poster')
})

test('the audiobooks library type maps to the wizard label', () => {
  assert.equal(libraryTypeLabelKey('audiobooks'), 'mediaType.audiobooks')
})

test('the tv and other library types share the wizard labels', () => {
  assert.equal(libraryTypeLabelKey('tv'), 'mediaType.seriesPlural')
  assert.equal(libraryTypeLabelKey('other'), 'libraryWizard.typeOtherVideos')
})

test('an unknown library type falls back to other', () => {
  assert.equal(libraryTypeLabelKey('podcast'), 'search.sectionOther')
})

test('a library says what it holds', async (tc) => {
  const cases: Array<{ name: string; type: string; counts: Record<string, number>; episodes: number; want: string[] }> = [
    { name: 'episodes come behind the series', type: 'tv', counts: { tv_series: 312 }, episodes: 8912, want: ['series=312', 'episodes=8912'] },
    { name: 'documentary series count as documentaries', type: 'documentary', counts: { documentary: 317, documentary_series: 158 }, episodes: 900, want: ['documentaries=475', 'episodes=900'] },
    { name: 'a type without items leaves no figure', type: 'movie', counts: { movie: 12, tv_series: 0 }, episodes: 0, want: ['movies=12'] },
    { name: 'films of a library for other videos are videos', type: 'other', counts: { movie: 3 }, episodes: 0, want: ['videos=3'] },
    { name: 'an unknown type still counts', type: 'movie', counts: { movie: 1, home_video: 3 }, episodes: 0, want: ['movies=1', 'items=3'] },
  ]
  for (const c of cases) {
    await tc.test(c.name, () => assert.deepEqual(libraryContents(c.type, c.counts, c.episodes).map((row) => `${row.noun}=${row.count}`), c.want))
  }
})
