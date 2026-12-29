// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Persists the music player repeat mode in localStorage

import type { RepeatMode } from '@/lib/queueAdvance'

const STORAGE_KEY = 'matinee.playback.repeat'
const DEFAULT_REPEAT_MODE: RepeatMode = 'all'

export function readRepeatMode(): RepeatMode {
  if (typeof window === 'undefined') return DEFAULT_REPEAT_MODE
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY)
    if (raw === 'off' || raw === 'all' || raw === 'one') return raw
    return DEFAULT_REPEAT_MODE
  } catch {
    return DEFAULT_REPEAT_MODE
  }
}

export function writeRepeatMode(mode: RepeatMode) {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.setItem(STORAGE_KEY, mode)
  } catch {
  }
}
