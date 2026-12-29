// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Splits the title formatEpisodeTitle joined, so the player sets the episode name large and the series with its number above it

export function playerHeading(full: string, seriesTitle?: string): { above: string; title: string } {
  if (!seriesTitle || !full.startsWith(`${seriesTitle}, `)) return { above: '', title: full }
  const match = full.slice(seriesTitle.length + 2).match(/^(S\d+ E\d+), (.+)$/)
  if (!match) return { above: seriesTitle, title: full.slice(seriesTitle.length + 2) }
  return { above: `${seriesTitle}, ${match[1]}`, title: match[2] }
}
