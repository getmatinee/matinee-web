// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Formats episode labels such as S1 E3

export function episodeName(raw?: string | null): string | null {
  const name = (raw ?? '').trim()
  return name || null
}

export function formatEpisodeNumber(episode?: number | null): string {
  return `E${episode ?? 0}`
}

export function formatEpisodeCode(
  season?: number | null,
  episode?: number | null,
): string | null {
  if (season == null || episode == null) return null
  return `S${season} ${formatEpisodeNumber(episode)}`
}

export function formatEpisodeTitle(
  seriesTitle: string,
  season?: number | null,
  episode?: number | null,
  title?: string | null,
): string {
  const name = episodeName(title)
  const parts = [seriesTitle, formatEpisodeCode(season, episode), name].filter(Boolean)
  return parts.join(', ')
}

export function formatEpisodeSubtitle(
  season?: number | null,
  episode?: number | null,
  title?: string | null,
): string {
  const name = episodeName(title)
  const parts = [formatEpisodeCode(season, episode), name].filter(Boolean)
  return parts.join(', ')
}
