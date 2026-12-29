// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// React hooks over the offline catalog and the resolution of data-directory artwork paths into WebView URLs

'use client'

import { useEffect, useRef, useState } from 'react'
import {
  type DownloadedItem,
  getCatalogSnapshot,
  getItemSnapshot,
  loadCatalog,
  subscribeCatalog,
} from '@/lib/offline/catalog'
import { convertFileSrc, getFileUri } from '@/lib/native/capacitor'

// Catalog mutates its items array in place, so every notification copies it into a fresh reference for React
export function useCatalogItems(): DownloadedItem[] {
  const [items, setItems] = useState<DownloadedItem[]>(() => [...getCatalogSnapshot()])

  useEffect(() => {
    const update = () => setItems([...getCatalogSnapshot()])
    const unsubscribe = subscribeCatalog(update)
    void loadCatalog().then(update).catch(() => {})
    return unsubscribe
  }, [])

  return items
}

// Optional selector narrows the subscription, so the component re-renders only when the selected value changes by Object.is
export function useOfflineItem(mediaId?: string): DownloadedItem | undefined
export function useOfflineItem<S>(
  mediaId: string | undefined,
  selector: (item: DownloadedItem | undefined) => S,
): S
export function useOfflineItem<S>(
  mediaId?: string,
  selector?: (item: DownloadedItem | undefined) => S,
): S | DownloadedItem | undefined {
  const select = selector ?? ((item: DownloadedItem | undefined) => item)
  const selectRef = useRef(select)
  selectRef.current = select

  const [selected, setSelected] = useState<S | DownloadedItem | undefined>(() =>
    select(mediaId ? getItemSnapshot(mediaId) : undefined),
  )
  const selectedRef = useRef(selected)
  selectedRef.current = selected

  useEffect(() => {
    if (!mediaId) {
      setSelected(selectRef.current(undefined))
      return
    }
    const update = () => {
      const next = selectRef.current(getItemSnapshot(mediaId))
      if (!Object.is(next, selectedRef.current)) {
        selectedRef.current = next
        setSelected(next)
      }
    }
    const unsubscribe = subscribeCatalog(update)
    void loadCatalog().then(update).catch(() => {})
    return unsubscribe
  }, [mediaId])

  return selected
}

// Null until resolved or when unavailable
export function useLocalArtwork(path?: string): string | null {
  const [src, setSrc] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    setSrc(null)
    if (!path) return
    void getFileUri(path).then((uri) => {
      if (!cancelled && uri) setSrc(convertFileSrc(uri))
    })
    return () => {
      cancelled = true
    }
  }, [path])

  return src
}
