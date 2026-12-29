// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Persists the audiobook playback speed in localStorage. Music always plays at normal speed

const PLAYBACK_RATES = [0.75, 1, 1.25, 1.5, 1.75, 2] as const
const STORAGE_KEY = 'matinee.playback.audiobookRate'

export function clampPlaybackRate(rate: number): number {
  return PLAYBACK_RATES.includes(rate as (typeof PLAYBACK_RATES)[number]) ? rate : 1
}

export function readAudiobookRate(): number {
  if (typeof window === 'undefined') return 1
  try {
    return clampPlaybackRate(Number(window.localStorage.getItem(STORAGE_KEY)))
  } catch {
    return 1
  }
}

export function writeAudiobookRate(rate: number): void {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.setItem(STORAGE_KEY, String(clampPlaybackRate(rate)))
  } catch {
  }
}

export function nextPlaybackRate(rate: number): number {
  const idx = PLAYBACK_RATES.indexOf(clampPlaybackRate(rate) as (typeof PLAYBACK_RATES)[number])
  return PLAYBACK_RATES[(idx + 1) % PLAYBACK_RATES.length]
}
