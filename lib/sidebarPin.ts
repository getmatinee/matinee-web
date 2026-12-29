// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Framework-free core of the desktop sidebar pin, from when labels show to the stored pin and the debounced pointer leave

export const COLLAPSE_DELAY_MS = 100

const STORAGE_KEY = 'sidebarPinned'

interface SidebarHold {
  pinned: boolean
  hovered: boolean
  focusWithin: boolean
  menuOpen: boolean
}

export function sidebarExpanded(hold: SidebarHold): boolean {
  return hold.pinned || hold.hovered || hold.focusWithin || hold.menuOpen
}

// Missing or unreadable value means pinned, which is what a fresh browser gets
export function readSidebarPinned(): boolean {
  try {
    return window.localStorage.getItem(STORAGE_KEY) !== 'false'
  } catch {
    return true
  }
}

export function writeSidebarPinned(pinned: boolean) {
  try {
    window.localStorage.setItem(STORAGE_KEY, String(pinned))
  } catch {}
}

interface HoverLatch {
  enter: () => void
  leave: () => void
  dispose: () => void
}

// True the moment the pointer enters and false only after the delay, so a pass across the edge does not flap the sidebar
export function createHoverLatch(onChange: (hovered: boolean) => void, delayMs = COLLAPSE_DELAY_MS): HoverLatch {
  let timer: ReturnType<typeof setTimeout> | null = null
  let hovered = false
  const clear = () => {
    if (timer === null) return
    clearTimeout(timer)
    timer = null
  }
  return {
    enter: () => {
      clear()
      if (hovered) return
      hovered = true
      onChange(true)
    },
    leave: () => {
      clear()
      if (!hovered) return
      timer = setTimeout(() => {
        timer = null
        hovered = false
        onChange(false)
      }, delayMs)
    },
    dispose: clear,
  }
}
