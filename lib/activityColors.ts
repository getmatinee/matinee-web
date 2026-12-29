// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Chart palette of the insight panels and the media type groups the activity charts split watch time into

export const ACTIVITY_COLORS = {
  bar: '#CE7A3A',
  barHover: '#E7BE72',
  movies: '#CE7A3A',
  series: '#E7BE72',
  documentaries: '#8A6B4E',
  music: '#5A6B4E',
  audiobooks: '#7C3B3B',
} as const

interface TypeGroup {
  key: string
  types: string[]
  labelKey: string
  color: string
}

const TYPE_GROUPS: TypeGroup[] = [
  { key: 'movies', types: ['movie'], labelKey: 'mediaType.movies', color: ACTIVITY_COLORS.movies },
  { key: 'series', types: ['tv_series'], labelKey: 'mediaType.seriesPlural', color: ACTIVITY_COLORS.series },
  {
    key: 'documentaries',
    types: ['documentary', 'documentary_series'],
    labelKey: 'mediaType.documentaries',
    color: ACTIVITY_COLORS.documentaries,
  },
  { key: 'music', types: ['music'], labelKey: 'mediaType.music', color: ACTIVITY_COLORS.music },
  { key: 'audiobooks', types: ['audiobook'], labelKey: 'mediaType.audiobooks', color: ACTIVITY_COLORS.audiobooks },
]

export interface GroupSeconds {
  key: string
  labelKey: string
  color: string
  seconds: number
}

export function groupSeconds(typeSeconds: Record<string, number>): GroupSeconds[] {
  return TYPE_GROUPS.map((g) => ({
    key: g.key,
    labelKey: g.labelKey,
    color: g.color,
    seconds: g.types.reduce((acc, t) => acc + (typeSeconds[t] ?? 0), 0),
  })).filter((g) => g.seconds > 0)
}
