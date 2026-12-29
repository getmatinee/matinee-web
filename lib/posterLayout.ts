// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Shared poster card dimensions for grid layout math

import { isAudioLibrary, isAudioType } from '@/lib/mediaTypes'

export const POSTER_CARD_WIDTH = 165
export const POSTER_CARD_GAP = 16

// Height over width of a 2:3 poster, square covers use 1
export const POSTER_ASPECT_RATIO = 1.5

// mt-2 plus h-10 of the title block, which the card markup must match for the content-visibility reserve to be right
const POSTER_TEXT_HEIGHT = 48

// Takes a media type or a library type, since rails pass their library and cards their item
export function isSquareType(libraryOrMediaType?: string): boolean {
  return isAudioType(libraryOrMediaType) || isAudioLibrary(libraryOrMediaType)
}

export type CoverAspect = 'poster' | 'square'

// Audio covers are always square, and a library a plugin fills may deliver square ones for its series
export function coverAspect(item: { media_type?: string; square_poster?: boolean }): CoverAspect {
  return item.square_poster || isSquareType(item.media_type) ? 'square' : 'poster'
}

export function libraryCoverAspect(library?: { library_type?: string; square_posters?: boolean } | null): CoverAspect {
  return library?.square_posters || isSquareType(library?.library_type) ? 'square' : 'poster'
}

// Matches the cover aspect so square covers do not reserve 2:3 poster height
export function posterCardIntrinsicHeight(aspect: CoverAspect): number {
  const cover = aspect === 'square' ? POSTER_CARD_WIDTH : Math.round(POSTER_CARD_WIDTH * POSTER_ASPECT_RATIO)
  return cover + POSTER_TEXT_HEIGHT
}
