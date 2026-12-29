// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Global search over the caller's libraries, one request that answers titles, episodes, artists, tracks and people

import type { PlaybackStateInfo } from '@/components/MediaGrid'
import { api } from '@/lib/api'
import type { RawMusicTrack } from '@/lib/musicTracks'

export interface SearchTitle {
  id: string
  title: string
  poster_url?: string
  release_date?: string
  media_type: string
  square_poster?: boolean
  rating_average?: number
  playback_state?: PlaybackStateInfo
}

// Title and media_id are those of the series
export interface SearchEpisode {
  id: string
  media_file_id: string
  media_id: string
  media_type: string
  title: string
  season_number: number
  episode_number: number
  episode_title?: string
  still_url?: string
  poster_url?: string
  backdrop_url?: string
  duration_seconds?: number
  progress_percent?: number
  watched?: boolean
}

interface SearchArtist {
  name: string
  album_count?: number
  poster_url?: string
}

interface SearchPerson {
  id: string
  name: string
  profile_url?: string
}

export interface SearchResults {
  media: SearchTitle[]
  episodes: SearchEpisode[]
  artists: SearchArtist[]
  tracks: RawMusicTrack[]
  people: SearchPerson[]
  hasMore?: Partial<Record<SearchGroup, boolean>>
  limits?: Partial<Record<SearchGroup, number>>
}

export type SearchGroup = 'media' | 'episodes' | 'artists' | 'tracks' | 'people'

export const EMPTY_SEARCH: SearchResults = { media: [], episodes: [], artists: [], tracks: [], people: [] }

export function hasMoreSearchResults(results: SearchResults): boolean {
  return Object.values(results.hasMore ?? {}).some(Boolean)
}

// Types restrict titles, while explicit groups also allow tracks from those media types
export async function searchLibrary(term: string, options: { limit?: number; types?: string[]; groups?: SearchGroup[] } = {}): Promise<SearchResults> {
  const { data } = await api.get('/search', {
    params: { q: term, limit: options.limit, types: options.types?.join(','), groups: options.groups?.join(',') },
  })
  return {
    media: data?.media ?? [],
    episodes: data?.episodes ?? [],
    artists: data?.artists ?? [],
    tracks: data?.tracks ?? [],
    people: data?.people ?? [],
    hasMore: data?.has_more,
    limits: data?.limits,
  }
}
