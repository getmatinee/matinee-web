// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Shared media-type predicates and label keys per media type and per library type, so search and the library dialogs agree

import type { CountedNoun } from '@/lib/countText'

const SECTION_LABEL_KEYS: Record<string, string> = {
  movie: 'mediaType.movies',
  tv_series: 'mediaType.seriesPlural',
  documentary: 'mediaType.documentaries',
  documentary_series: 'mediaType.documentaries',
  music: 'mediaType.music',
  audiobook: 'mediaType.audiobooks',
  other: 'search.sectionOther',
}

export function mediaTypeLabelKey(mediaType: string | undefined | null): string {
  return SECTION_LABEL_KEYS[mediaType ?? ''] ?? SECTION_LABEL_KEYS.other
}

const COUNTED_AS: Array<[noun: CountedNoun, mediaTypes: string[]]> = [
  ['movies', ['movie']],
  ['series', ['tv_series']],
  ['documentaries', ['documentary', 'documentary_series']],
  ['albums', ['music']],
  ['books', ['audiobook']],
]

// What a library holds in the words of its type, with documentary series among the documentaries and the episodes behind the series
export function libraryContents(libraryType: string, mediaCounts: Record<string, number>, episodes: number): Array<{ noun: CountedNoun; count: number }> {
  const known = new Set(COUNTED_AS.flatMap(([, mediaTypes]) => mediaTypes))
  const rest = Object.entries(mediaCounts).reduce((sum, [mediaType, count]) => (known.has(mediaType) ? sum : sum + count), 0)
  const contents = COUNTED_AS.map(([noun, mediaTypes]) => ({
    noun: noun === 'movies' && libraryType === 'other' ? ('videos' as const) : noun,
    count: mediaTypes.reduce((sum, mediaType) => sum + (mediaCounts[mediaType] ?? 0), 0),
  }))
  return [...contents, { noun: 'episodes' as const, count: episodes }, { noun: 'items' as const, count: rest }].filter(({ count }) => count > 0)
}

const LIBRARY_TYPE_LABEL_KEYS: Record<string, string> = {
  movie: 'mediaType.movies',
  documentary: 'mediaType.documentaries',
  tv: 'mediaType.seriesPlural',
  music: 'mediaType.music',
  audiobooks: 'mediaType.audiobooks',
  other: 'libraryWizard.typeOtherVideos',
}

// The libraries endpoint spells its types differently from the media rows, so this is its own table
export function libraryTypeLabelKey(type: string): string {
  return LIBRARY_TYPE_LABEL_KEYS[type] ?? SECTION_LABEL_KEYS.other
}

export function isAudioType(mediaType: string | undefined | null): boolean {
  return mediaType === 'music' || mediaType === 'audiobook'
}

// Mirrors mediatype.IsAudioLibrary on the server, and the column only holds these spellings so an exact match is enough
export function isAudioLibrary(libraryType: string | undefined | null): boolean {
  return libraryType === 'music' || libraryType === 'audiobooks'
}
