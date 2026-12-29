// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Tests for the season a series opens at and the text of its tab

import assert from 'node:assert/strict'
import test from 'node:test'

import { openingSeason, seasonLabel } from '@/lib/seasons'

const seasons = [{ season_number: 0 }, { season_number: 1 }, { season_number: 2 }]
const years = [{ season_number: 2026 }, { season_number: 2025 }, { season_number: 0 }]

test('a series opens with the season it continues in', async (tc) => {
  const cases = [
    { name: 'the season of a link before the one being watched', seasons, resume: { season_number: 1 }, linked: 2, want: 2 },
    { name: 'the season of the resume point when the linked one is gone', seasons, resume: { season_number: 2 }, linked: 9, want: 2 },
    { name: 'the season of the resume point', seasons, resume: { season_number: 2 }, want: 2 },
    { name: 'the specials when they are the resume point', seasons, resume: { season_number: 0 }, want: 0 },
    { name: 'the first real season without a resume point', seasons, resume: null, want: 1 },
    { name: 'the first real season once everything is watched', seasons, resume: { season_number: null }, want: 1 },
    { name: 'the first real season when the resume point has none here', seasons, resume: { season_number: 7 }, want: 1 },
    { name: 'the specials when there is nothing else', seasons: [{ season_number: 0 }], resume: null, want: 0 },
    { name: 'nothing without seasons', seasons: [], resume: null, want: null },
    { name: 'the newest year of a channel, whatever was watched last', seasons: years, newest: true, resume: { season_number: 2025 }, want: 2026 },
    { name: 'the linked year of a channel', seasons: years, newest: true, resume: null, linked: 2025, want: 2025 },
  ]
  for (const c of cases) {
    await tc.test(c.name, () => assert.equal(openingSeason({ seasons: c.seasons, newest_first: c.newest }, c.resume, c.linked), c.want))
  }
})

test('a year stands alone and a season keeps its word', () => {
  const t = (key: string, vars?: Record<string, string>) => [key, vars?.number].filter(Boolean).join(' ')
  assert.equal(seasonLabel(t, 2026, true), '2026')
  assert.equal(seasonLabel(t, 2026), 'seriesDetail.seasonNumber 2026')
  assert.equal(seasonLabel(t, 0, true), 'seriesDetail.specials')
})
