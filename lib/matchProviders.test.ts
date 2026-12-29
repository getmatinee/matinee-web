// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Tests of the services a title can be searched with and the ids it is known by

import assert from 'node:assert/strict'
import test from 'node:test'
import { knownIds, matchProviders, searchArtist, searchTerms } from '@/lib/matchProviders'

test('each type asks its own services, and plugins only join for films and series', () => {
  assert.deepEqual(matchProviders('movie', ['anidb']), ['tmdb', 'omdb', 'anidb'])
  assert.deepEqual(matchProviders('documentary_series', []), ['tmdb', 'tvdb'])
  assert.deepEqual(matchProviders('music', ['anidb']), ['musicbrainz', 'audiodb', 'discogs'])
  assert.deepEqual(matchProviders('audiobook', []), ['audible', 'storytel', 'musicbrainz'])
})

test('the service that matched the title leads its ids', () => {
  assert.deepEqual(knownIds({ tmdb_id: 45745, tvdb_id: null, imdb_id: 'tt1727587' }, undefined, 'imdb'), ['IMDb tt1727587', 'TMDB 45745'])
  assert.deepEqual(knownIds({}, { discogs: '99', anidb: 7 }, 'anidb'), ['anidb 7', 'Discogs 99'])
  assert.deepEqual(knownIds({}, undefined, undefined), [])
})

test('an album of many singers is searched as a compilation', () => {
  assert.equal(searchArtist('A, B, C, D'), 'Various Artists')
  assert.equal(searchArtist('A, B, C'), 'A, B, C')
  assert.equal(searchArtist(undefined), '')
})

test('the year of a file name is searched as the year, and a title that only looks like one stays whole', () => {
  assert.deepEqual(searchTerms('Sprite Fright (2021)', null), { title: 'Sprite Fright', year: '2021' })
  assert.deepEqual(searchTerms('Dune (2020)', '2021-09-15'), { title: 'Dune', year: '2021' })
  assert.deepEqual(searchTerms('Blade Runner 2049', undefined), { title: 'Blade Runner 2049', year: '' })
  assert.deepEqual(searchTerms('(2012)', undefined), { title: '(2012)', year: '' })
})
