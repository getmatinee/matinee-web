// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Taps on the video. A click plays or pauses, a double click toggles fullscreen, a double tap near an edge seeks

'use client'

import { useCallback, useEffect, useRef, type PointerEvent as ReactPointerEvent } from 'react'
import { accumulateTap, isDoubleTap, mouseClick, NO_TAP_SEEK, seekZoneFor, TAP_WINDOW_MS } from '@/lib/playerSeek'

export interface TapSeekHandlers {
  onPointerUp: (e: ReactPointerEvent<HTMLElement>) => void
}

export function useTapSeek({
  onTogglePlay,
  onToggleFullscreen,
  onTapPicture,
  onSeekBy,
  onFeedback,
}: {
  onTogglePlay: () => void
  onToggleFullscreen: () => void
  onTapPicture: () => void
  onSeekBy: (seconds: number) => void
  onFeedback: (seconds: number) => void
}): TapSeekHandlers {
  const handlers = useRef({ onTogglePlay, onToggleFullscreen, onTapPicture, onSeekBy, onFeedback })
  handlers.current = { onTogglePlay, onToggleFullscreen, onTapPicture, onSeekBy, onFeedback }

  const burst = useRef(NO_TAP_SEEK)
  const commitTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const lastClickAt = useRef(0)

  // Whole burst travels as one seek, so the picture jumps once however often it was tapped
  const scheduleCommit = useCallback(() => {
    if (commitTimer.current) clearTimeout(commitTimer.current)
    commitTimer.current = setTimeout(() => {
      const { offset } = burst.current
      burst.current = { ...burst.current, offset: 0 }
      handlers.current.onFeedback(0)
      if (offset !== 0) handlers.current.onSeekBy(offset)
    }, TAP_WINDOW_MS)
  }, [])

  useEffect(() => () => clearTimeout(commitTimer.current), [])

  const onPointerUp = useCallback(
    (e: ReactPointerEvent<HTMLElement>) => {
      if (e.pointerType === 'mouse') {
        if (e.button !== 0) return
        const click = mouseClick(lastClickAt.current, Date.now())
        lastClickAt.current = click.lastAt
        // Second click toggles play back, so a double click changes fullscreen and nothing else
        handlers.current.onTogglePlay()
        if (click.double) handlers.current.onToggleFullscreen()
        return
      }
      const box = e.currentTarget.getBoundingClientRect()
      const zone = seekZoneFor(e.clientX - box.left, e.clientY - box.top, box.width, box.height)
      const now = Date.now()
      const pending = burst.current.offset
      // Landing outside the zones ends the burst, and what it had gathered still travels
      if (zone === 'none' && pending !== 0) {
        if (commitTimer.current) clearTimeout(commitTimer.current)
        burst.current = NO_TAP_SEEK
        handlers.current.onFeedback(0)
        handlers.current.onSeekBy(pending)
        return
      }
      const seeking = pending !== 0 || isDoubleTap(burst.current, now)
      if (zone === 'none' || !seeking) {
        burst.current = { offset: 0, zone, lastAt: now }
        handlers.current.onTapPicture()
        return
      }
      burst.current = accumulateTap(burst.current, zone, now)
      handlers.current.onFeedback(burst.current.offset)
      scheduleCommit()
    },
    [scheduleCommit],
  )

  return { onPointerUp }
}
