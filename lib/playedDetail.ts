// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Names what plays behind a series or album title, for the live list and the play history

import { formatEpisodeSubtitle } from '@/lib/episodeTitle'

interface PlayedItem {
  title: string
  file_title?: string | null
  season_number?: number | null
  episode_number?: number | null
  episode_title?: string | null
}

// The episode or track behind a title, and empty for a film
export function playedDetail(item: PlayedItem): string {
  if (item.season_number != null && item.episode_number != null) {
    return formatEpisodeSubtitle(item.season_number, item.episode_number, item.episode_title)
  }
  return item.file_title && item.file_title !== item.title ? item.file_title : ''
}
