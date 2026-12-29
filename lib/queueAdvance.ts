// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Repeat rules of the music queue

export type RepeatMode = 'off' | 'all' | 'one'

export function nextRepeatMode(mode: RepeatMode): RepeatMode {
  return mode === 'all' ? 'one' : mode === 'one' ? 'off' : 'all'
}

// Null ends playback, and the same index back means restart in place, as repeat-one and a queue of one ask
export function nextQueueIndex(repeat: RepeatMode, index: number, length: number): number | null {
  if (length <= 0) return null
  if (repeat === 'off' && index >= length - 1) return null
  if (repeat === 'one') return index
  return (index + 1) % length
}
