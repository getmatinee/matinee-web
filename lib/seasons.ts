// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Which season a series page opens with and what its tab says

import type { SeriesResume } from '@/lib/seriesResume'

type Translate = (key: string, vars?: Record<string, string>) => string

interface OpeningSeries {
  seasons?: Array<{ season_number?: number | null }> | null
  newest_first?: boolean
}

// Season a link names comes first. The specials in season 0 only win when there is nothing else
export function openingSeason(series: OpeningSeries, resume: Pick<SeriesResume, 'season_number'> | null, linked?: number | null): number | null {
  const numbers = (series.seasons ?? []).map((season) => season.season_number).filter((number): number is number => number != null)
  // Channels with the newest video on top always open there, whatever was watched last
  const wanted = [linked, series.newest_first ? null : resume?.season_number]
  return wanted.find((number) => number != null && numbers.includes(number)) ?? numbers.find((number) => number > 0) ?? numbers[0] ?? null
}

// Libraries with the newest video on top divide by year, and a year needs no word beside it
export function seasonLabel(t: Translate, season: number, newestFirst?: boolean): string {
  if (season === 0) return t('seriesDetail.specials')
  return newestFirst ? String(season) : t('seriesDetail.seasonNumber', { number: String(season) })
}
