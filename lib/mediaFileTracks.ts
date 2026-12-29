// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Audio and subtitle tracks of one media file, with the defaults the server resolved for the account

'use client'

import { useEffect, useState } from 'react'
import { api } from '@/lib/api'
import { getLocalFileSnapshot } from '@/lib/offline/catalog'
import type { ApiTrack } from '@/lib/trackLabels'
import { parseChapters, type Chapter } from '@/lib/chapters'

// Server knows a track by its container stream index, sent as audio_track_index to play a non-default track
export interface PlayerTrack extends ApiTrack {
  track_index?: number
}

// Empty subtitle language is a real answer meaning no subtitles
export interface TrackDefaults {
  audioLanguage: string
  subtitleLanguage: string
  subtitleForced?: boolean
}

// seriesIdOfFile is the series a manual track choice is written against, not the title being browsed
export interface MediaFileTracks {
  audioTracks: PlayerTrack[]
  subtitleTracks: PlayerTrack[]
  defaults: TrackDefaults
  seriesIdOfFile: string
  chapters: Chapter[]
  subtitleOffsetMs: number
}

const noDefaults: TrackDefaults = { audioLanguage: '', subtitleLanguage: '' }
const noMediaFileTracks: MediaFileTracks = { audioTracks: [], subtitleTracks: [], defaults: noDefaults, seriesIdOfFile: '', chapters: [], subtitleOffsetMs: 0 }

// Reads the /tracks response, which downloads also keep verbatim in the offline catalog
export function parseMediaFileTracks(data: any): MediaFileTracks {
  return {
    audioTracks: data?.audio_tracks || [],
    subtitleTracks: data?.subtitle_tracks || [],
    defaults: {
      audioLanguage: data?.defaults?.audio_language ?? '',
      subtitleLanguage: data?.defaults?.subtitle_language ?? '',
      subtitleForced: Boolean(data?.defaults?.subtitle_forced),
    },
    seriesIdOfFile: data?.series_media_id || '',
    chapters: parseChapters(data?.chapters),
    subtitleOffsetMs: Number.isFinite(data?.subtitle_offset_ms) ? data.subtitle_offset_ms : 0,
  }
}

export async function fetchMediaFileTracks(mediaFileId: string): Promise<MediaFileTracks> {
  const { data } = await api.get(`/media-files/${mediaFileId}/tracks`)
  return parseMediaFileTracks(data)
}

function storedMediaFileTracks(mediaFileId: string): MediaFileTracks | null {
  const stored = getLocalFileSnapshot(mediaFileId)?.file.tracks
  return stored && typeof stored === 'object' ? parseMediaFileTracks(stored) : null
}

export interface LocalSubtitleFile {
  language: string
  title?: string
  forced?: boolean
  default?: boolean
  localPath?: string
}

// Subtitles are exactly the WebVTT files on the device, so a local playback never offers a track that needs the server
export function downloadedPlaybackTracks(stored: unknown, subtitles: LocalSubtitleFile[] | undefined): MediaFileTracks {
  const tracks = stored && typeof stored === 'object' ? parseMediaFileTracks(stored) : noMediaFileTracks
  return {
    ...tracks,
    subtitleTracks: (subtitles ?? []).filter((subtitle) => Boolean(subtitle.localPath)).map((subtitle) => ({
      language: subtitle.language || 'und',
      title: subtitle.title || null,
      forced_track: Boolean(subtitle.forced),
      default_track: Boolean(subtitle.default),
      playable: true,
    })),
  }
}

// Synchronous and offline, so a downloaded file starts without waiting on /tracks
export function localPlaybackTracks(mediaFileId: string): MediaFileTracks {
  const file = getLocalFileSnapshot(mediaFileId)?.file
  return downloadedPlaybackTracks(file?.tracks, file?.subtitles)
}

// Never rejects. A failed request falls back to the track list a download kept, so tracks are still labelled offline
export async function loadMediaFileTracks(mediaFileId: string): Promise<MediaFileTracks> {
  try {
    return await fetchMediaFileTracks(mediaFileId)
  } catch {
    return storedMediaFileTracks(mediaFileId) ?? noMediaFileTracks
  }
}

export function useMediaFileTracks(mediaFileId: string | null | undefined): MediaFileTracks {
  const [tracks, setTracks] = useState<MediaFileTracks>(noMediaFileTracks)

  useEffect(() => {
    if (!mediaFileId) {
      setTracks(noMediaFileTracks)
      return
    }
    let cancelled = false
    void loadMediaFileTracks(mediaFileId).then((loaded) => {
      if (!cancelled) setTracks(loaded)
    })
    return () => {
      cancelled = true
    }
  }, [mediaFileId])

  return tracks
}
