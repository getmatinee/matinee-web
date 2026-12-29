// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Places a subtitle at the top where the file says so, otherwise at the bottom

export type CuePlacement = 'top' | 'bottom'

// WebVTT line counts from the top while snapToLines holds and from the bottom when negative, else it is a percentage. 'auto' is the bottom line
export function cuePlacement(cue: { line: number | 'auto'; snapToLines: boolean }): CuePlacement {
  if (cue.line === 'auto') return 'bottom'
  if (cue.snapToLines) return cue.line >= 0 ? 'top' : 'bottom'
  return cue.line <= 50 ? 'top' : 'bottom'
}

// The server refuses to store more than five minutes either way, and the player stays inside the same bounds
export const SUBTITLE_OFFSET_LIMIT_MS = 5 * 60 * 1000
const SUBTITLE_OFFSET_STEP_MS = 250

export function stepSubtitleOffset(offsetMs: number, steps: number): number {
  return Math.min(SUBTITLE_OFFSET_LIMIT_MS, Math.max(-SUBTITLE_OFFSET_LIMIT_MS, offsetMs + steps * SUBTITLE_OFFSET_STEP_MS))
}

// Signed seconds with two decimals, since the steps are quarter seconds
export function formatSubtitleOffset(offsetMs: number): string {
  const seconds = (offsetMs / 1000).toFixed(2)
  return offsetMs > 0 ? `+${seconds} s` : `${seconds} s`
}

// Positive offsets show every cue later, so the cue due now is the one the file has offset seconds earlier
export function cuesActiveAt<T extends { startTime: number; endTime: number }>(cues: ArrayLike<T> | null, time: number, offsetSeconds: number): T[] {
  if (!cues) return []
  const fileTime = time - offsetSeconds
  const active: T[] = []
  for (let i = 0; i < cues.length; i++) {
    const cue = cues[i]
    if (cue.startTime <= fileTime && fileTime < cue.endTime) active.push(cue)
  }
  return active
}
