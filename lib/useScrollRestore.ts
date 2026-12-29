// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Restores exact library offsets after detail routes and keeps the visible item when grid columns change

'use client'

import { useEffect, type RefObject } from 'react'
import { findScrollParent } from '@/lib/scroll'
import type { MediaGridScrollApi } from '@/components/MediaGrid'

const PREFIX = 'libraryScroll:'
const RESTORE_RETRY_FRAMES = 120

interface StoredPosition {
  top: number
  index: number
  remainder: number
  columns: number
}

function readStored(key: string): StoredPosition | null {
  try {
    const value = JSON.parse(sessionStorage.getItem(PREFIX + key) ?? 'null')
    if (!value || !['top', 'index', 'remainder', 'columns'].every((field) => Number.isFinite(value[field]) && value[field] >= 0)) return null
    return value as StoredPosition
  } catch {
    return null
  }
}

export function useScrollRestore(
  key: string,
  ready: boolean,
  rootRef: RefObject<HTMLElement | null>,
  scrollApiRef: RefObject<MediaGridScrollApi | null>,
  prioritize: (index: number) => void,
  grid = true,
): void {
  useEffect(() => {
    const root = rootRef.current
    if (!ready || !root) return
    const scroller = findScrollParent(root)
    if (!scroller) return
    const stored = readStored(key)
    let restoring = stored !== null
    let frame = 0
    let tries = 0
    let cancelled = false

    const save = () => {
      if (restoring || cancelled) return
      const metrics = grid ? scrollApiRef.current?.getScrollMetrics() : null
      if (grid && !metrics) return
      const gridOffset = metrics ? scroller.scrollTop - metrics.containerTop : 0
      const inGrid = Math.max(0, gridOffset)
      const row = metrics ? Math.floor(inGrid / metrics.rowHeight) : 0
      const position: StoredPosition = {
        top: scroller.scrollTop,
        index: metrics ? row * metrics.columns : 0,
        remainder: metrics ? inGrid - row * metrics.rowHeight : 0,
        columns: gridOffset >= 0 ? metrics?.columns ?? 0 : 0,
      }
      try {
        sessionStorage.setItem(PREFIX + key, JSON.stringify(position))
      } catch {}
    }

    const restore = () => {
      if (cancelled || !stored) return
      const metrics = grid ? scrollApiRef.current?.getScrollMetrics() : null
      if (!grid || metrics) {
        const target = metrics && stored.columns > 0 && metrics.columns !== stored.columns
          ? Math.max(0, metrics.containerTop) + Math.floor(stored.index / metrics.columns) * metrics.rowHeight + stored.remainder
          : stored.top
        scroller.scrollTop = Math.min(target, Math.max(0, scroller.scrollHeight - scroller.clientHeight))
        prioritize(stored.index)
        // The router can reset scrolling in the frame that mounts the page
        frame = requestAnimationFrame(() => {
          if (cancelled) return
          scroller.scrollTop = Math.min(target, Math.max(0, scroller.scrollHeight - scroller.clientHeight))
          restoring = false
        })
        return
      }
      if (++tries < RESTORE_RETRY_FRAMES) frame = requestAnimationFrame(restore)
      else restoring = false
    }

    if (stored) frame = requestAnimationFrame(restore)
    else scroller.scrollTop = 0
    scroller.addEventListener('scroll', save, { passive: true })
    root.addEventListener('click', save, true)
    window.addEventListener('pagehide', save)
    return () => {
      cancelled = true
      cancelAnimationFrame(frame)
      scroller.removeEventListener('scroll', save)
      root.removeEventListener('click', save, true)
      window.removeEventListener('pagehide', save)
    }
  }, [key, ready, rootRef, scrollApiRef, prioritize, grid])
}
