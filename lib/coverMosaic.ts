// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Picks the covers of a playlist. Four different ones make a mosaic, fewer show the first

function mosaicCovers(
  urls: ReadonlyArray<string | null | undefined> | null | undefined,
): string[] {
  const distinct: string[] = []
  for (const url of urls ?? []) {
    if (!url || distinct.includes(url)) continue
    distinct.push(url)
    if (distinct.length === 4) break
  }
  if (distinct.length === 4) return distinct
  if (distinct.length > 0) return [distinct[0]]
  return []
}

// Manually chosen cover always wins as a single full-bleed cover
export function coverSelection(
  override: string | null | undefined,
  urls: ReadonlyArray<string | null | undefined> | null | undefined,
): string[] {
  if (override) return [override]
  return mosaicCovers(urls)
}
