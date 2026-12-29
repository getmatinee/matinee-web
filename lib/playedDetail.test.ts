// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Tests for the episode or track named beside a playing title

import assert from 'node:assert/strict'
import test from 'node:test'

import { playedDetail } from '@/lib/playedDetail'

test('a playing episode is named with its number, a track by its own title and a film not at all', () => {
  assert.equal(playedDetail({ title: 'Dark', file_title: '', season_number: 2, episode_number: 1, episode_title: 'Secrets' }), 'S2 E1, Secrets')
  assert.equal(playedDetail({ title: 'Jazz Sampler', file_title: 'Acid Trumpet' }), 'Acid Trumpet')
  assert.equal(playedDetail({ title: 'Arrival', file_title: 'Arrival' }), '')
  assert.equal(playedDetail({ title: 'Arrival' }), '')
})
