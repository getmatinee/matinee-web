// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Binds the sidebar pin core to the aside element, held open by the pointer, keyboard focus or an open library menu

'use client'

import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createHoverLatch, readSidebarPinned, sidebarExpanded, writeSidebarPinned } from '@/lib/sidebarPin'

export function useSidebarPin(menuOpen: boolean, enabled: boolean) {
  const asideRef = useRef<HTMLElement>(null)
  const [pinned, setPinnedState] = useState(true)
  const [hovered, setHovered] = useState(false)
  const [focusWithin, setFocusWithin] = useState(false)
  const [latch] = useState(() => createHoverLatch(setHovered))

  // Navigation mounts after auth and never hydrates from server markup, so the stored value can land before the first paint
  useLayoutEffect(() => {
    setPinnedState(readSidebarPinned())
  }, [])

  useEffect(() => {
    const el = asideRef.current
    if (!enabled || !el) return
    // React's synthetic enter and leave follow the fiber tree, so the portaled menu and dialog would count as inside
    const onFocusIn = (e: FocusEvent) => {
      if ((e.target as HTMLElement).matches(':focus-visible')) setFocusWithin(true)
    }
    const onFocusOut = (e: FocusEvent) => {
      if (!el.contains(e.relatedTarget as Node | null)) setFocusWithin(false)
    }
    el.addEventListener('mouseenter', latch.enter)
    el.addEventListener('mouseleave', latch.leave)
    el.addEventListener('focusin', onFocusIn)
    el.addEventListener('focusout', onFocusOut)
    return () => {
      el.removeEventListener('mouseenter', latch.enter)
      el.removeEventListener('mouseleave', latch.leave)
      el.removeEventListener('focusin', onFocusIn)
      el.removeEventListener('focusout', onFocusOut)
      latch.dispose()
    }
  }, [latch, enabled])

  const setPinned = (value: boolean) => {
    setPinnedState(value)
    writeSidebarPinned(value)
  }

  return { asideRef, pinned, setPinned, expanded: sidebarExpanded({ pinned, hovered, focusWithin, menuOpen }) }
}
