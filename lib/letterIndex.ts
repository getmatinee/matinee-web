// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Server-side letter index for the A-Z jump bar, from GET /media/letters under the exact ordering the grid pages through

export interface ServerLetter {
  letter: string
  index: number
}

// Listings the index covers and the media type the endpoint forces, null meaning the unfiltered /media listing
const LETTER_TYPES: Record<string, string | null> = {
  '/media': null,
  '/music': 'music',
  '/audiobooks': 'audiobook',
  '/tv': null,
}

// Named rather than filtered by type, since a reclassified show in one library would shift every index
const SERIES_LISTING = '/tv'

// Named too, since this grid collapses large series and sorts on the raw title
const GROUPED_AUDIOBOOK_LISTING = '/audiobooks'

// Null when the server has no index for the listing, meaning a sort other than title or a grouped view other than the audiobook grid
export function lettersQuery(
  endpoint: string,
  params: Record<string, string | number | undefined>,
): Record<string, string | number> | null {
  if (!(endpoint in LETTER_TYPES)) return null
  if (params.sort !== 'title') return null
  if (params.group && endpoint !== GROUPED_AUDIOBOOK_LISTING) return null
  const query: Record<string, string | number> = {}
  const type = LETTER_TYPES[endpoint]
  if (type && !params.group) query.type = type
  if (endpoint === SERIES_LISTING) query.listing = 'series'
  if (params.group) query.listing = 'book_series'
  for (const key of ['library_id', 'genre', 'sort', 'order']) {
    const value = params[key]
    if (value !== undefined && value !== '') query[key] = value
  }
  return query
}

// Server index is exact, so a letter it lacks stays disabled even mid-load
export function mergeLetterIndex(server: ServerLetter[] | null, loaded: Map<string, number>): Map<string, number> {
  if (!server || server.length === 0) return loaded
  const map = new Map<string, number>()
  for (const { letter, index } of server) {
    if (index >= 0 && !map.has(letter)) map.set(letter, index)
  }
  return map
}

// Derived letters only hold once the whole listing is in, so the caller then loads every remaining page
export function needsAllPagesForLetters(withLetters: boolean, hasServerIndex: boolean): boolean {
  return withLetters && !hasServerIndex
}

// Target from an index that outlived its listing is clamped to the last slot, and an empty listing has nothing to jump to
export function clampJumpIndex(index: number | undefined, count: number): number | null {
  if (index == null || index < 0 || count <= 0) return null
  return Math.min(index, count - 1)
}
