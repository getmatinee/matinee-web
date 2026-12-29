// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Resolves what to play for a media item, a movie's file or the right series episode, and assembles the player payload

import { api } from '@/lib/api'
import { formatEpisodeTitle } from '@/lib/episodeTitle'
import { isSeriesType, mediaApiPath } from '@/lib/mediaRoutes'
import { mediaParts } from '@/lib/mediaFiles'
import type { MediaPart } from '@/lib/partTimeline'
import { seriesResumeEpisode, type SeriesResume } from '@/lib/seriesResume'

export interface MediaPlayerPayload {
  mediaFileId: string
  parts?: MediaPart[]
  title: string
  seriesTitle?: string
  seriesMediaId?: string
  posterUrl?: string
  startTime?: number
}

interface OpenMediaPlayerInput {
  mediaId: string
  mediaType: string
  title: string
  seriesTitle?: string
  posterUrl?: string
  mediaFileId?: string
  startTime?: number
}

interface EpisodeRef {
  mediaFileId: string
  seasonNumber: number
  episodeNumber: number
  episodeName?: string | null
}

// GET /tv/{id} carries no top-level `files`, so a series never resolves the way a movie does
async function firstSeriesEpisode(seriesId: string): Promise<EpisodeRef | null> {
  const { data } = await api.get(mediaApiPath('tv_series', seriesId))

  // Seasons and episodes arrive in the order the library plays them
  for (const season of data?.seasons || []) {
    for (const episode of season?.episodes || []) {
      if (!episode?.media_file_id) continue
      return {
        mediaFileId: episode.media_file_id,
        seasonNumber: season.season_number,
        episodeNumber: episode.episode_number,
        episodeName: episode.title,
      }
    }
  }
  return null
}

// Null when the request fails, which every caller treats like a series with nothing to continue
export async function fetchSeriesResume(seriesId: string): Promise<SeriesResume | null> {
  try {
    const { data } = await api.get<SeriesResume>(`/playback/series/${seriesId}/resume`)
    return data ?? null
  } catch {
    return null
  }
}

// Server owns which episode a series starts at, and only a series with nothing left to continue falls back to the first episode
async function resolveSeriesEpisode(seriesId: string): Promise<EpisodeRef | null> {
  const episode = seriesResumeEpisode(await fetchSeriesResume(seriesId))
  if (!episode) return firstSeriesEpisode(seriesId)
  return {
    mediaFileId: episode.mediaFileId,
    seasonNumber: episode.seasonNumber,
    episodeNumber: episode.episodeNumber,
    episodeName: episode.episodeTitle,
  }
}

export async function openMediaPlayer(input: OpenMediaPlayerInput): Promise<MediaPlayerPayload | null> {
  const { mediaId, mediaType, title, seriesTitle, posterUrl, mediaFileId: knownFileId, startTime } = input

  if (isSeriesType(mediaType)) {
    if (knownFileId) {
      return { mediaFileId: knownFileId, title, seriesTitle, seriesMediaId: mediaId, posterUrl, startTime }
    }
    const episode = await resolveSeriesEpisode(mediaId)
    if (!episode) return null
    return {
      mediaFileId: episode.mediaFileId,
      title: formatEpisodeTitle(title, episode.seasonNumber, episode.episodeNumber, episode.episodeName),
      seriesTitle: seriesTitle ?? title,
      seriesMediaId: mediaId,
      posterUrl,
      // Resume is the player's business, and it reads /playback/state/<file>
      startTime,
    }
  }

  // Fetched even when the file to play is known, because a title in parts is only whole with all of them
  let media: { poster_url?: string } | null = null
  let parts: MediaPart[] = []
  try {
    const response = await api.get(mediaApiPath(mediaType, mediaId))
    media = response.data
    parts = mediaParts(response.data)
  } catch {
    if (!knownFileId) return null
  }

  const mediaFileId = knownFileId ?? parts[0]?.id
  if (!mediaFileId) return null

  return {
    mediaFileId,
    parts: parts.some((part) => part.id === mediaFileId) ? parts : undefined,
    title,
    seriesTitle,
    posterUrl: posterUrl ?? media?.poster_url ?? undefined,
    startTime,
  }
}

