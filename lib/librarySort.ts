// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Shared sort model of the library grids, sorted server-side, and of the playlist and watchlist overviews, sorted client-side

'use client'

import { useCallback, useEffect, useState } from 'react'

export type LibrarySortValue =
  | 'title_asc'
  | 'title_desc'
  | 'created_at_desc'
  | 'rating_desc'
  | 'release_desc'

export interface LibrarySortOption {
  value: LibrarySortValue
  sort: string
  order: 'asc' | 'desc'
}

export const LIBRARY_SORT_OPTIONS: LibrarySortOption[] = [
  { value: 'title_asc', sort: 'title', order: 'asc' },
  { value: 'title_desc', sort: 'title', order: 'desc' },
  { value: 'created_at_desc', sort: 'created_at', order: 'desc' },
  { value: 'rating_desc', sort: 'rating_average', order: 'desc' },
  { value: 'release_desc', sort: 'release_date', order: 'desc' },
]

// Playlist and watchlist endpoints have a fixed ORDER BY, so only values sortCollectionItems understands belong here
export const COLLECTION_SORT_OPTIONS: LibrarySortOption[] = LIBRARY_SORT_OPTIONS.filter((option) =>
  ['title_asc', 'title_desc', 'created_at_desc'].includes(option.value),
)

// Values outside the collection subset fall back to title order, so a stale stored sort cannot scramble the page
export function sortCollectionItems<T extends { name: string; created_at?: string }>(
  items: T[],
  value: LibrarySortValue,
): T[] {
  const sorted = [...items]
  if (value === 'title_desc') {
    sorted.sort((a, b) => b.name.localeCompare(a.name))
  } else if (value === 'created_at_desc') {
    sorted.sort((a, b) => new Date(b.created_at ?? 0).getTime() - new Date(a.created_at ?? 0).getTime())
  } else {
    sorted.sort((a, b) => a.name.localeCompare(b.name))
  }
  return sorted
}

export function pinnedFirst<T extends { name: string; created_at?: string }>(
  items: T[],
  isPinned: (item: T) => boolean,
  value: LibrarySortValue,
): T[] {
  return [
    ...items.filter(isPinned),
    ...sortCollectionItems(
      items.filter((item) => !isPinned(item)),
      value,
    ),
  ]
}

export function getSortSpec(value: LibrarySortValue): { sort: string; order: 'asc' | 'desc' } {
  const option = LIBRARY_SORT_OPTIONS.find((o) => o.value === value) ?? LIBRARY_SORT_OPTIONS[2]
  return { sort: option.sort, order: option.order }
}

export function isLibrarySortValue(value: string | null | undefined): value is LibrarySortValue {
  return LIBRARY_SORT_OPTIONS.some((o) => o.value === value)
}

function readStoredSort(storageKey: string, defaultValue: LibrarySortValue): LibrarySortValue {
  try {
    const stored = window.localStorage.getItem(storageKey)
    if (isLibrarySortValue(stored)) return stored
  } catch {}
  return defaultValue
}

// Null only during the first client render, so SSR markup stays deterministic
function useStoredPageValue<T extends string>(
  storageKey: string,
  read: (key: string) => T,
): [T | null, (value: T) => void] {
  const [state, setState] = useState<{ key: string; value: T | null }>({
    key: storageKey,
    value: null,
  })

  // Key changes happen on the client, so the new page's value resolves synchronously and never flaps to null
  if (state.key !== storageKey) {
    setState({ key: storageKey, value: read(storageKey) })
  }

  useEffect(() => {
    setState((prev) =>
      prev.key === storageKey && prev.value !== null ? prev : { key: storageKey, value: read(storageKey) },
    )
  }, [storageKey, read])

  const update = useCallback(
    (value: T) => {
      setState({ key: storageKey, value })
      try {
        window.localStorage.setItem(storageKey, value)
      } catch {}
    },
    [storageKey],
  )

  return [state.key === storageKey ? state.value : null, update]
}

export function useLibrarySort(
  pageKey: string,
  defaultValue: LibrarySortValue,
): [LibrarySortValue | null, (value: LibrarySortValue) => void] {
  const read = useCallback((key: string) => readStoredSort(key, defaultValue), [defaultValue])
  return useStoredPageValue(`librarySort:${pageKey}`, read)
}

function readStoredGenre(storageKey: string): string {
  try {
    return window.localStorage.getItem(storageKey) ?? ''
  } catch {
    return ''
  }
}

// Kept like the sort, so a visit to a detail page and back lands on the filtered grid again
export function useLibraryGenre(pageKey: string): [string | null, (value: string) => void] {
  return useStoredPageValue(`libraryGenre:${pageKey}`, readStoredGenre)
}
