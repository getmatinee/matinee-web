// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Tests for the credits block

import assert from 'node:assert/strict'
import test from 'node:test'

import { buildAudiobookCredits, buildCredits, type ExtendedDetails } from '@/lib/credits'

const names: Record<string, string> = { en: 'English', ja: 'Japanese' }
const languageName = (code: string) => names[code] ?? ''

const full: ExtendedDetails = {
  director: 'Leah McKendrick',
  production_companies: ['Escape Artists', 'Sony Pictures', 'Stage 6', 'Fourth Co'],
  original_language: 'en',
  status: 'Released',
  imdb_id: 'tt123',
  homepage: 'https://example.org',
}

const cases: Array<{ name: string; details: ExtendedDetails | null; series: boolean; rows: string[] }> = [
  {
    name: 'a movie lists director, production, language and links, never its status',
    details: full,
    series: false,
    rows: ['credits.directedBy', 'mediaExtra.production', 'common.originalLanguage', 'credits.links'],
  },
  {
    name: 'a series shows a known status in its own words',
    details: { status: 'Ended' },
    series: true,
    rows: ['mediaExtra.status'],
  },
  {
    name: 'an unknown series status stays out rather than showing English',
    details: { status: 'In Production' },
    series: true,
    rows: [],
  },
  {
    name: 'a language code without a name stays out',
    details: { original_language: 'xx' },
    series: false,
    rows: [],
  },
  {
    name: 'missing details give no rows',
    details: null,
    series: false,
    rows: [],
  },
]

for (const c of cases) {
  test(c.name, () => {
    assert.deepEqual(
      buildCredits(c.details, { series: c.series, languageName }).map((r) => r.labelKey),
      c.rows,
    )
  })
}

test('production is capped at three companies', () => {
  const production = buildCredits(full, { series: false, languageName }).find((r) => r.labelKey === 'mediaExtra.production')
  assert.deepEqual(production?.values.map((v) => v.text), ['Escape Artists', 'Sony Pictures', 'Stage 6'])
})

test('the series status resolves to a translation key', () => {
  const [row] = buildCredits({ status: 'Returning Series' }, { series: true, languageName })
  assert.deepEqual(row.values, [{ textKey: 'credits.statusReturning' }])
})

test('links point at IMDb and the homepage', () => {
  const links = buildCredits(full, { series: false, languageName }).find((r) => r.labelKey === 'credits.links')
  assert.deepEqual(links?.values, [
    { text: 'IMDb', href: 'https://www.imdb.com/title/tt123' },
    { textKey: 'common.website', href: 'https://example.org' },
  ])
})

test('an audiobook lists its narrator and its series with the book number', () => {
  assert.deepEqual(buildAudiobookCredits({ narrator: 'Heiner Hitz', book_series: 'Globi', book_number: 3 }, '/audiobooks/series?name=Globi'), [
    { labelKey: 'credits.narratedBy', values: [{ text: 'Heiner Hitz' }] },
    { labelKey: 'credits.series', values: [{ text: 'Globi #3', href: '/audiobooks/series?name=Globi', internal: true }] },
  ])
})

test('an audiobook without narrator or series gives no rows', () => {
  assert.deepEqual(buildAudiobookCredits({ narrator: ' ', book_series: null }), [])
})

test('a series without a book number shows its name alone', () => {
  const [row] = buildAudiobookCredits({ book_series: 'TKKG' })
  assert.deepEqual(row.values, [{ text: 'TKKG', href: undefined, internal: false }])
})
