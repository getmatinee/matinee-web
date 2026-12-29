// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Tests for episode labels

import assert from 'node:assert/strict'
import test from 'node:test'

import {
  episodeName,
  formatEpisodeCode,
  formatEpisodeNumber,
  formatEpisodeSubtitle,
  formatEpisodeTitle,
} from '@/lib/episodeTitle'

test('episode numbers stand as they are', () => {
  assert.equal(formatEpisodeNumber(3), 'E3')
  assert.equal(formatEpisodeNumber(180), 'E180')
  assert.equal(formatEpisodeNumber(null), 'E0')
})

test('the code needs both numbers', () => {
  assert.equal(formatEpisodeCode(1, 3), 'S1 E3')
  assert.equal(formatEpisodeCode(2014, 180), 'S2014 E180')
  assert.equal(formatEpisodeCode(null, 3), null)
  assert.equal(formatEpisodeCode(1, null), null)
})

test('the title joins what is known', () => {
  assert.equal(formatEpisodeTitle('Dark', 1, 1, 'Secrets'), 'Dark, S1 E1, Secrets')
  assert.equal(formatEpisodeTitle('Dark', 1, 1, null), 'Dark, S1 E1')
  assert.equal(formatEpisodeSubtitle(1, 1, 'Secrets'), 'S1 E1, Secrets')
})

// The server strips the series prefix at scan time, so a provider title that really starts with the series name must survive
test('a title that starts with the series name is left alone', () => {
  assert.equal(episodeName('Alias Grace'), 'Alias Grace')
  assert.equal(formatEpisodeSubtitle(1, 1, 'Alias Grace'), 'S1 E1, Alias Grace')
})

test('a blank title leaves no stray separator', () => {
  assert.equal(episodeName('   '), null)
  assert.equal(episodeName(null), null)
  assert.equal(formatEpisodeSubtitle(1, 1, '  '), 'S1 E1')
})
