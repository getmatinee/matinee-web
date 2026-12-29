// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Maps media types to their UI route segments and API paths

const SEGMENTS: Record<string, string> = {
  movie: 'movies',
  tv_series: 'tv',
  documentary: 'documentaries',
  documentary_series: 'tv',
  music: 'music',
  audiobook: 'audiobooks',
}

/** TV shows and documentary series from a mixed documentary library */
export function isSeriesType(mediaType: string | undefined | null): boolean {
  return mediaType === 'tv_series' || mediaType === 'documentary_series'
}

function segmentForType(mediaType: string): string {
  return SEGMENTS[mediaType] ?? 'media'
}

// Query-param routes like /movies/detail?id= keep the whole app statically exportable into the native mobile shell
export function mediaDetailPath(mediaType: string, mediaId: string): string {
  return `/${segmentForType(mediaType)}/detail?id=${encodeURIComponent(mediaId)}`
}

// Opens the series at that episode
export function episodePath(mediaType: string, mediaId: string, episodeId: string): string {
  return `${mediaDetailPath(mediaType, mediaId)}&episode=${encodeURIComponent(episodeId)}`
}

export function personDetailPath(personId: string): string {
  return `/people/detail?id=${encodeURIComponent(personId)}`
}

/** Presets for sort and genre apply to that visit only and are never persisted */
export function libraryDetailPath(libraryId: string, preset?: { sort?: string; genre?: string }): string {
  let path = `/libraries/detail?id=${encodeURIComponent(libraryId)}`
  if (preset?.sort) path += `&sort=${encodeURIComponent(preset.sort)}`
  if (preset?.genre) path += `&genre=${encodeURIComponent(preset.genre)}`
  return path
}

// Series answer with their seasons from /tv, every other item from /media
export function mediaApiPath(mediaType: string, mediaId: string): string {
  return isSeriesType(mediaType) ? `/tv/${mediaId}` : `/media/${mediaId}`
}

export function bookSeriesPath(name: string, libraryId?: string): string {
  const base = `/audiobooks/series?name=${encodeURIComponent(name)}`
  return libraryId ? `${base}&library_id=${encodeURIComponent(libraryId)}` : base
}

export function artistPath(name: string, libraryId?: string): string {
  const base = `/music/artist?name=${encodeURIComponent(name)}`
  return libraryId ? `${base}&library_id=${encodeURIComponent(libraryId)}` : base
}
