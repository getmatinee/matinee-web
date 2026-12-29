// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Library browsing state lasts through detail routes and ends when the user leaves the library

const ACTIVE = 'libraryVisit'
const PREFIX = 'libraryScroll:'
const TAB = 'libraryTab:'
const DETAIL_PATHS = new Set([
  '/movies/detail', '/tv/detail', '/documentaries/detail', '/media/detail',
  '/music/detail', '/music/artist', '/audiobooks/detail', '/audiobooks/series', '/people/detail',
])

export function updateLibraryVisit(pathname: string, libraryId: string | null): void {
  try {
    const next = pathname === '/libraries/detail' ? libraryId : null
    if (next && sessionStorage.getItem(ACTIVE) === next) return
    if (!next && DETAIL_PATHS.has(pathname)) return
    for (const key of Object.keys(sessionStorage)) {
      if (key.startsWith(PREFIX) || key.startsWith(TAB)) sessionStorage.removeItem(key)
    }
    if (next) sessionStorage.setItem(ACTIVE, next)
    else sessionStorage.removeItem(ACTIVE)
  } catch {}
}

export function libraryVisitTab(libraryId: string): 'albums' | 'artists' {
  updateLibraryVisit('/libraries/detail', libraryId)
  try {
    return sessionStorage.getItem(TAB + libraryId) === 'artists' ? 'artists' : 'albums'
  } catch {
    return 'albums'
  }
}

export function saveLibraryVisitTab(libraryId: string, tab: 'albums' | 'artists'): void {
  try {
    sessionStorage.setItem(TAB + libraryId, tab)
  } catch {}
}
