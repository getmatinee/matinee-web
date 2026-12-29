// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Tests for the play label of a series and the episode it opens

import assert from 'node:assert/strict'
import test from 'node:test'

import { seriesPlayLabelKey, seriesResumeEpisode, type SeriesResume } from '@/lib/seriesResume'

function resume(overrides: Partial<SeriesResume>): SeriesResume {
  return {
    series_media_id: 'series-1',
    status: 'resume',
    media_file_id: 'file-9',
    episode_id: 'episode-9',
    season_number: 2,
    episode_number: 4,
    episode_title: 'The Long Way Round',
    still_url: null,
    position_seconds: 0,
    duration_seconds: 2400,
    progress_percent: 0,
    ...overrides,
  }
}

test('a series never played reads Play', () => {
  assert.equal(seriesPlayLabelKey(resume({ status: 'start' })), 'common.play')
})

test('the episode after a finished one reads Play, not Resume', () => {
  assert.equal(seriesPlayLabelKey(resume({ status: 'resume', position_seconds: 0 })), 'common.play')
})

test('a position above zero reads Resume whatever the status says', () => {
  assert.equal(seriesPlayLabelKey(resume({ status: 'resume', position_seconds: 0.5 })), 'detailCommon.resume')
})

test('a finished series reads Replay', () => {
  const finished = resume({
    status: 'completed',
    media_file_id: null,
    episode_id: null,
    season_number: null,
    episode_number: null,
    episode_title: null,
    duration_seconds: null,
  })
  assert.equal(seriesPlayLabelKey(finished), 'detailCommon.replay')
  assert.equal(seriesResumeEpisode(finished), null)
})

test('an unreachable resume endpoint falls back to Play', () => {
  assert.equal(seriesPlayLabelKey(null), 'common.play')
  assert.equal(seriesResumeEpisode(null), null)
})

// Client walking the seasons would send a viewer who skipped S1E2 and finished S2E3 back to S1E2, where the server answers S2E4
test('the named episode wins over any earlier unwatched one', () => {
  assert.deepEqual(seriesResumeEpisode(resume({})), {
    mediaFileId: 'file-9',
    episodeId: 'episode-9',
    seasonNumber: 2,
    episodeNumber: 4,
    episodeTitle: 'The Long Way Round',
  })
})

test('an episode without a season or episode number is not playable', () => {
  assert.equal(seriesResumeEpisode(resume({ season_number: null })), null)
  assert.equal(seriesResumeEpisode(resume({ media_file_id: null })), null)
})
