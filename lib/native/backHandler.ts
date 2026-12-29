// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// LIFO stack of Android back-button consumers like the video player, dialogs and the nav drawer, asked before the listener navigates
'use client'

import { useEffect, useRef } from 'react'

type BackHandler = () => boolean
const stack: BackHandler[] = []

function pushBackHandler(handler: BackHandler): () => void {
  stack.push(handler)
  return () => {
    const idx = stack.lastIndexOf(handler)
    if (idx >= 0) stack.splice(idx, 1)
  }
}

// Newest handlers first. True when one of them consumed the press
export function consumeBack(): boolean {
  for (let i = stack.length - 1; i >= 0; i--) {
    if (stack[i]()) return true
  }
  return false
}

// Handler lives in a ref so callers may pass a fresh closure every render. Returning anything but false consumes the press
export function useBackHandler(active: boolean, handler: () => boolean | void): void {
  const handlerRef = useRef(handler)
  handlerRef.current = handler

  useEffect(() => {
    if (!active) return
    return pushBackHandler(() => handlerRef.current() !== false)
  }, [active])
}
