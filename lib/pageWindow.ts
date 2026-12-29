// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Page arithmetic for the progressively loaded library grids

export const EAGER_PAGES = 2

// Page of the index plus the one after, clamped to the page count, since a screenful near a page edge spans both
export function pagesAround(index: number, pageSize: number, totalPages: number): number[] {
  if (index < 0 || pageSize <= 0 || totalPages <= 0) return []
  const page = Math.min(totalPages, Math.floor(index / pageSize) + 1)
  return page < totalPages ? [page, page + 1] : [page]
}
