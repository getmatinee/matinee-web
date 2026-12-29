// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Tests for the title shown in the player

import assert from 'node:assert/strict'
import test from 'node:test'

import { formatEpisodeTitle } from '@/lib/episodeTitle'
import { playerHeading } from '@/lib/playerHeading'

test('an episode shows its name, with the series and the number above', () => {
  assert.deepEqual(playerHeading(formatEpisodeTitle('Dark', 1, 1, 'Secrets'), 'Dark'), { above: 'Dark, S1 E1', title: 'Secrets' })
  assert.deepEqual(playerHeading(formatEpisodeTitle('Dark', 1, 1, 'Lies, and more'), 'Dark'), { above: 'Dark, S1 E1', title: 'Lies, and more' })
})

test('an episode without a name shows its number', () => {
  assert.deepEqual(playerHeading(formatEpisodeTitle('Dark', 1, 1, null), 'Dark'), { above: 'Dark', title: 'S1 E1' })
})

test('a film keeps its whole title, also when it has a comma or starts like a series', () => {
  assert.deepEqual(playerHeading('Me, Myself and Irene'), { above: '', title: 'Me, Myself and Irene' })
  assert.deepEqual(playerHeading('Dark City', 'Dark'), { above: '', title: 'Dark City' })
})
