// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Batched fetch of watched and progress summaries for media grids

import { api } from '@/lib/api'

interface PlaybackSummary {
  media_id: string
  watched: boolean
  in_progress: boolean
  progress_percent: number
  current_file_id?: string
}

// Summaries carry no position, so the synthetic playback_state the cards read uses current_time_seconds 1 as the in-progress sentinel
export async function withPlaybackSummaries<T extends { id: string; media_type?: string }>(items: T[]): Promise<T[]> {
  // Music tracks keep no progress, so albums are never asked about and never get a mark
  const ids = items.filter((m) => m.id && m.media_type !== 'music').map((m) => m.id)
  if (ids.length === 0) return items
  try {
    const { data } = await api.post<PlaybackSummary[]>('/playback/summary', { media_ids: ids })
    const map = new Map((data || []).map((s) => [s.media_id, s]))
    return items.map((m) => {
      const s = map.get(m.id)
      if (!s) return m
      return {
        ...m,
        playback_state: {
          watched: s.watched,
          progress_percent: s.progress_percent,
          current_time_seconds: s.in_progress ? 1 : 0,
          current_file_id: s.current_file_id,
        },
      }
    })
  } catch {
    return items
  }
}
