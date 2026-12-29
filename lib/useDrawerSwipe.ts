// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Left-edge swipe gesture for the mobile nav drawer. The edge-start requirement keeps horizontal media carousels from opening it

'use client'

import { useEffect, useRef } from 'react'

interface DrawerSwipeOptions {
  isOpen: boolean
  onOpen: () => void
  onClose: () => void
}

const EDGE_ZONE = 24
const TRIGGER_DX = 60
const VERTICAL_SLOP = 30
const MOBILE_MAX_WIDTH = 1024

export function useDrawerSwipe({ isOpen, onOpen, onClose }: DrawerSwipeOptions): void {
  const stateRef = useRef({ isOpen, onOpen, onClose })
  stateRef.current = { isOpen, onOpen, onClose }

  useEffect(() => {
    let startX = 0
    let startY = 0
    let tracking: 'open' | 'close' | null = null
    let done = false

    const onTouchStart = (e: TouchEvent) => {
      tracking = null
      done = false
      if (e.touches.length !== 1 || window.innerWidth >= MOBILE_MAX_WIDTH) return
      startX = e.touches[0].clientX
      startY = e.touches[0].clientY
      if (stateRef.current.isOpen) {
        tracking = 'close'
      } else if (startX <= EDGE_ZONE) {
        tracking = 'open'
      }
    }

    const onTouchMove = (e: TouchEvent) => {
      if (!tracking || done || e.touches.length !== 1) return
      const dx = e.touches[0].clientX - startX
      const dy = e.touches[0].clientY - startY
      if (Math.abs(dx) < TRIGGER_DX && Math.abs(dy) > VERTICAL_SLOP) {
        tracking = null
        return
      }
      if (tracking === 'open' && dx >= TRIGGER_DX && Math.abs(dx) > Math.abs(dy)) {
        done = true
        stateRef.current.onOpen()
      } else if (tracking === 'close' && dx <= -TRIGGER_DX && Math.abs(dx) > Math.abs(dy)) {
        done = true
        stateRef.current.onClose()
      }
    }

    const onTouchEnd = () => {
      tracking = null
      done = false
    }

    window.addEventListener('touchstart', onTouchStart, { passive: true })
    window.addEventListener('touchmove', onTouchMove, { passive: true })
    window.addEventListener('touchend', onTouchEnd, { passive: true })
    window.addEventListener('touchcancel', onTouchEnd, { passive: true })
    return () => {
      window.removeEventListener('touchstart', onTouchStart)
      window.removeEventListener('touchmove', onTouchMove)
      window.removeEventListener('touchend', onTouchEnd)
      window.removeEventListener('touchcancel', onTouchEnd)
    }
  }, [])
}
