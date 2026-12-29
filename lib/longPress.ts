// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Framework-free hold detector, where only a press held for the whole hold time completes

export interface LongPress {
  start: () => void
  cancel: () => void
}

// Starting again while a hold runs keeps the running clock, so a repeating key cannot restart the hold
export function createLongPress({ holdMs, onComplete }: { holdMs: number; onComplete: () => void }): LongPress {
  let timer: ReturnType<typeof setTimeout> | null = null
  return {
    start: () => {
      if (timer) return
      timer = setTimeout(() => {
        timer = null
        onComplete()
      }, holdMs)
    },
    cancel: () => {
      if (!timer) return
      clearTimeout(timer)
      timer = null
    },
  }
}
