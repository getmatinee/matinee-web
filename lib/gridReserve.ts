// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Remembers the poster grid's card size so the next first paint reserves the virtualized height instead of shifting the page

export interface RememberedGrid {
  columns: number
  rowHeight: number
  gap: number
}

const KEY_PREFIX = 'matinee:grid-card:'

export function reservedGridHeight(count: number, grid: RememberedGrid | null): number | undefined {
  if (!grid || count <= 0 || grid.columns <= 0 || grid.rowHeight <= 0) return undefined
  return Math.max(0, Math.ceil(count / grid.columns) * grid.rowHeight - grid.gap)
}

export function readRememberedGrid(aspect: string): RememberedGrid | null {
  if (typeof window === 'undefined') return null
  try {
    const parsed = JSON.parse(localStorage.getItem(KEY_PREFIX + aspect) || 'null')
    if (
      typeof parsed?.columns !== 'number' ||
      typeof parsed?.rowHeight !== 'number' ||
      typeof parsed?.gap !== 'number'
    ) {
      return null
    }
    return parsed
  } catch {
    return null
  }
}

export function rememberGrid(aspect: string, grid: RememberedGrid): void {
  if (typeof window === 'undefined') return
  try {
    localStorage.setItem(KEY_PREFIX + aspect, JSON.stringify(grid))
  } catch {}
}
