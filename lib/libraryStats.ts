// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// What a library holds, as the one line its settings show

import { countText, type CountedNoun } from '@/lib/countText'
import { formatBytes } from '@/lib/format'

export interface LibraryStats {
  media_counts: Record<string, number>
  episodes: number
  files: number
  media_bytes: number
  trickplay: { enabled: boolean; eligible: number; ready: number; bytes: number }
}

// Series and albums hold their episodes and tracks as files, so each type lists the counts its pages show
function counts(libraryType: string, stats: LibraryStats): [CountedNoun, number][] {
  const media = stats.media_counts
  switch (libraryType) {
    case 'tv':
      return [['series', media.tv_series ?? 0], ['episodes', stats.episodes]]
    case 'documentary':
      return [['documentaries', media.documentary ?? 0], ['series', media.documentary_series ?? 0], ['episodes', stats.episodes]]
    case 'music':
      return [['albums', media.music ?? 0], ['tracks', stats.files]]
    case 'audiobooks':
      return [['books', media.audiobook ?? 0]]
    case 'other':
      return [['videos', media.movie ?? 0]]
    default:
      return [['movies', media.movie ?? 0]]
  }
}

export function libraryStatsText(t: Parameters<typeof countText>[0], libraryType: string, stats: LibraryStats, locale: string): string {
  const parts = counts(libraryType, stats)
    .filter(([, count], index) => index === 0 || count > 0)
    .map(([noun, count]) => countText(t, noun, count, locale))
  return [...parts, formatBytes(stats.media_bytes)].join(', ')
}
