// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Track helpers shared by the music, audiobook and player code, from the backend track shape to progress and downloads

import { sortAlbumFiles, trackTitleFromFile, type AlbumFile } from '@/lib/albumFiles'
import { fileUnavailable } from '@/lib/mediaFiles'
import type { MusicTrack } from '@/lib/audio/engine'
import type { DownloadRequest } from '@/lib/offline/downloadManager'
import { AUDIO_QUALITY_KBPS, readAudioPreferences } from '@/lib/audioPreferences'

export interface RawMusicTrack {
  media_file_id: string
  track_title: string
  artist?: string
  track_number?: number
  disc_number?: number
  album_id: string
  album_title: string
  album_artist?: string
  album_year?: number
  poster_url?: string
  library_id?: string
  duration_seconds?: number
  replaygain_track_gain?: number | null
  replaygain_album_gain?: number | null
  position?: number
  unavailable?: boolean
}

// Collections keep entries whose files are gone, and every queue built from one leaves them out
export function playableTracksOf(tracks: RawMusicTrack[]): RawMusicTrack[] {
  return tracks.filter((track) => !track.unavailable)
}

interface QueuedAlbumFile extends AlbumFile {
  id: string
  artist?: string
  duration_seconds?: number
  replaygain_track_gain?: number | null
  replaygain_album_gain?: number | null
  missing_since?: string | null
}

export interface QueuedAlbum {
  id: string
  title: string
  album_artist?: string
  release_date?: string | null
  poster_url?: string
  library_id?: string
  media_type?: string
  files: QueuedAlbumFile[]
}

export interface AlbumStart {
  fileId?: string
  startTime?: number
  playable?: (fileId: string) => boolean
}

// Files that cannot play stay out of the queue. A start position belongs to its file, so it goes when that file does
export function albumQueue(album: QueuedAlbum, start: AlbumStart = {}): { tracks: MusicTrack[]; index: number; startTime: number } {
  const { fileId, startTime = 0, playable } = start
  const files = sortAlbumFiles(album.files).filter((file) => (playable ? playable(file.id) : !fileUnavailable(file)))
  const tracks = files.map((file) => ({
    mediaFileId: file.id,
    trackTitle: trackTitleFromFile(file),
    artist: file.artist || album.album_artist,
    trackNumber: file.track_number,
    discNumber: file.disc_number,
    albumId: album.id,
    albumTitle: album.title,
    albumArtist: album.album_artist || undefined,
    albumYear: album.release_date ? Number(album.release_date.slice(0, 4)) || undefined : undefined,
    posterUrl: album.poster_url,
    libraryId: album.library_id,
    durationSeconds: file.duration_seconds,
    mediaType: album.media_type,
    replaygainTrackGain: file.replaygain_track_gain ?? undefined,
    replaygainAlbumGain: file.replaygain_album_gain ?? undefined,
  }))
  const index = fileId ? tracks.findIndex((track) => track.mediaFileId === fileId) : 0
  return index < 0 ? { tracks, index: 0, startTime: 0 } : { tracks, index, startTime }
}

interface DownloadableMedia {
  media_type: string
  title: string
  library_id?: string | null
  poster_url?: string | null
  backdrop_url?: string | null
  album_artist?: string
}

interface DownloadableFile extends AlbumFile {
  id: string
  artist?: string
  duration_seconds?: number
}

// Finished tracks draw nothing
export function trackProgressPercent(state?: { watched?: boolean; progress_percent?: number }): number {
  if (!state || state.watched) return 0
  return state.progress_percent ?? 0
}

const AUDIO_MEDIA_TYPES = new Set(['music', 'audiobook'])

// Every media downloaded as one item goes through here. Only audio carries a bitrate, since a bitrate without a height means fetch the audio alone
export function mediaDownloadRequest(
  mediaId: string,
  media: DownloadableMedia,
  files: DownloadableFile[],
): DownloadRequest | null {
  if (files.length === 0) return null
  const mediaType = media.media_type
  return {
    mediaId,
    mediaType,
    title: media.title,
    libraryId: media.library_id ?? undefined,
    posterUrl: media.poster_url ?? null,
    backdropUrl: media.backdrop_url ?? null,
    files: files.map((file) => ({
      mediaFileId: file.id,
      title: file.title ?? media.title,
      artist: file.artist ?? media.album_artist ?? undefined,
      trackNumber: file.track_number ?? undefined,
      durationSeconds: file.duration_seconds ?? undefined,
    })),
    audioKbps: AUDIO_MEDIA_TYPES.has(mediaType)
      ? AUDIO_QUALITY_KBPS[readAudioPreferences().downloadQuality]
      : undefined,
  }
}

export function rawTrackToMusicTrack(t: RawMusicTrack, mediaType = 'music'): MusicTrack {
  return {
    mediaFileId: t.media_file_id,
    trackTitle: t.track_title,
    artist: t.artist,
    trackNumber: t.track_number,
    discNumber: t.disc_number,
    albumId: t.album_id,
    albumTitle: t.album_title,
    albumArtist: t.album_artist,
    albumYear: t.album_year,
    posterUrl: t.poster_url,
    libraryId: t.library_id,
    durationSeconds: t.duration_seconds,
    replaygainTrackGain: t.replaygain_track_gain ?? undefined,
    replaygainAlbumGain: t.replaygain_album_gain ?? undefined,
    mediaType,
  }
}
