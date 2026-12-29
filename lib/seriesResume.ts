// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Which episode of a series to open and how to label the button

type SeriesResumeStatus = 'start' | 'resume' | 'completed'

// Wire shape of GET /playback/series/{id}/resume. Episode fields are null exactly when completed
export interface SeriesResume {
  series_media_id: string
  status: SeriesResumeStatus
  media_file_id: string | null
  episode_id: string | null
  season_number: number | null
  episode_number: number | null
  episode_title: string | null
  still_url: string | null
  position_seconds: number
  duration_seconds: number | null
  progress_percent: number
}

export interface SeriesResumeEpisode {
  mediaFileId: string
  episodeId: string
  seasonNumber: number
  episodeNumber: number
  episodeTitle: string | null
}

// Null when nothing is left to continue. Nothing is re-derived here, or the client would disagree with Continue Watching
export function seriesResumeEpisode(resume: SeriesResume | null): SeriesResumeEpisode | null {
  if (!resume) return null
  const { media_file_id, episode_id, season_number, episode_number } = resume
  if (!media_file_id || !episode_id || season_number == null || episode_number == null) return null
  return {
    mediaFileId: media_file_id,
    episodeId: episode_id,
    seasonNumber: season_number,
    episodeNumber: episode_number,
    episodeTitle: resume.episode_title,
  }
}

// Follows the position rather than the status, since "resume" also covers the untouched episode after a finished one
export function seriesPlayLabelKey(resume: SeriesResume | null): string {
  if (resume && resume.position_seconds > 0) return 'detailCommon.resume'
  if (resume?.status === 'completed') return 'detailCommon.replay'
  return 'common.play'
}
