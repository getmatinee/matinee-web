// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Keeps an open page current by asking again when the tab comes back to the front and every few minutes while it stays there
import { useEffect, useRef } from 'react'

const REVALIDATE_EVERY_MS = 5 * 60_000
const REVALIDATE_MIN_AGE_MS = 60_000

// Tab flipped back and forth asks only once
export function revalidateDue(lastAskedAt: number, now: number): boolean {
  return now - lastAskedAt >= REVALIDATE_MIN_AGE_MS
}

export function useRevalidateWhileVisible(revalidate: () => void, enabled: boolean): void {
  const lastAskedRef = useRef(0)
  useEffect(() => {
    if (lastAskedRef.current === 0) lastAskedRef.current = Date.now()
    if (!enabled) return
    const ask = () => {
      if (document.visibilityState !== 'visible' || !revalidateDue(lastAskedRef.current, Date.now())) return
      lastAskedRef.current = Date.now()
      revalidate()
    }
    const timer = window.setInterval(ask, REVALIDATE_EVERY_MS)
    document.addEventListener('visibilitychange', ask)
    return () => {
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', ask)
    }
  }, [revalidate, enabled])
}
