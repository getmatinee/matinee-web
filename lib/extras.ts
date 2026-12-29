// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Trailers and extras of a title

const EXTRA_TYPES = ['trailer', 'featurette', 'behind_the_scenes', 'deleted_scene', 'interview', 'scene', 'short', 'other'] as const

type ExtraType = (typeof EXTRA_TYPES)[number]

// id plays like a media file id, an empty title means the rail names the extra by its kind, and stillUrl is a server path that takes the asset token
export interface MediaExtra {
  id: string
  extraType: ExtraType
  title: string
  durationSeconds?: number
  stillUrl?: string
}

// trailerInAppOnly is set in Kids mode, where the trailer plays embedded and nothing leads to the video site
export interface TitleExtras {
  trailerUrl: string | null
  trailerInAppOnly: boolean
  extras: MediaExtra[]
}

export const NO_EXTRAS: TitleExtras = { trailerUrl: null, trailerInAppOnly: false, extras: [] }

// Kinds a newer server adds read as "other", so the rail never shows a raw key
export function parseTitleExtras(data: any): TitleExtras {
  const extras: MediaExtra[] = Array.isArray(data?.extras)
    ? data.extras.flatMap((entry: any) =>
        typeof entry?.id === 'string' && entry.id
          ? [{
              id: entry.id,
              extraType: EXTRA_TYPES.includes(entry.extra_type) ? entry.extra_type : 'other',
              title: typeof entry.title === 'string' ? entry.title : '',
              durationSeconds: typeof entry.duration_seconds === 'number' ? entry.duration_seconds : undefined,
              stillUrl: typeof entry.still_url === 'string' && entry.still_url.startsWith('/api/') ? entry.still_url : undefined,
            }]
          : [],
      )
    : []
  const link = trailerLink(data?.trailer_url)
  const trailerInAppOnly = data?.trailer_in_app_only === true
  // In Kids mode a link that cannot be embedded could only open outside the app, so it is dropped
  return { trailerUrl: trailerInAppOnly && link && !trailerEmbed(link) ? null : link, trailerInAppOnly, extras }
}

const TRAILER_SITES: Record<string, string> = {
  'www.youtube.com': 'YouTube',
  'youtube.com': 'YouTube',
  'vimeo.com': 'Vimeo',
}

// Only an https link to a known video site is kept, since the page hands it to the browser and to an embedded player
export function trailerLink(value: unknown): string | null {
  if (typeof value !== 'string') return null
  try {
    const url = new URL(value)
    return url.protocol === 'https:' && TRAILER_SITES[url.hostname] ? url.toString() : null
  } catch {
    return null
  }
}

export function trailerSite(link: string): string {
  try {
    return TRAILER_SITES[new URL(link).hostname] ?? ''
  } catch {
    return ''
  }
}

// Null for a link without a readable video id. YouTube sets no cookie from this host before playback
export function trailerEmbed(link: string): string | null {
  try {
    const url = new URL(link)
    const site = TRAILER_SITES[url.hostname]
    if (site === 'YouTube') {
      const id = url.searchParams.get('v') ?? ''
      return /^[\w-]{6,20}$/.test(id) ? `https://www.youtube-nocookie.com/embed/${id}?autoplay=1&playsinline=1&rel=0` : null
    }
    if (site === 'Vimeo') {
      const id = url.pathname.slice(1)
      return /^\d+$/.test(id) ? `https://player.vimeo.com/video/${id}?autoplay=1` : null
    }
  } catch {
    return null
  }
  return null
}
