// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Swipe-down-to-dismiss gesture for full-screen sheets like the now-playing view
'use client'

import { useRef, type TouchEvent } from 'react'

const TRIGGER_DY = 70
const HORIZONTAL_SLOP = 40

export interface SheetSwipeHandlers {
  onTouchStart: (e: TouchEvent) => void
  onTouchMove: (e: TouchEvent) => void
  onTouchEnd: () => void
}

export function useSheetSwipe(onDismiss: () => void): SheetSwipeHandlers {
  const dismissRef = useRef(onDismiss)
  dismissRef.current = onDismiss
  const gesture = useRef({ startX: 0, startY: 0, tracking: false, done: false })

  return {
    onTouchStart: (e) => {
      if (e.touches.length !== 1) {
        gesture.current.tracking = false
        return
      }
      gesture.current = {
        startX: e.touches[0].clientX,
        startY: e.touches[0].clientY,
        tracking: true,
        done: false,
      }
    },
    onTouchMove: (e) => {
      const g = gesture.current
      if (!g.tracking || g.done || e.touches.length !== 1) return
      const dx = e.touches[0].clientX - g.startX
      const dy = e.touches[0].clientY - g.startY
      if (Math.abs(dx) > HORIZONTAL_SLOP && Math.abs(dx) > Math.abs(dy)) {
        g.tracking = false
        return
      }
      if (dy >= TRIGGER_DY && dy > Math.abs(dx)) {
        g.done = true
        dismissRef.current()
      }
    },
    onTouchEnd: () => {
      gesture.current.tracking = false
      gesture.current.done = false
    },
  }
}
