// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Video seek rules for keyboard, media session and tap zones. The base step must match the TV port and SEEK_INCREMENT_MS in WebVideoPlayer.java

export const SEEK_STEP_SECONDS = 10

// Spoken word is followed sentence by sentence, so audiobooks jump further, the step the catalogue apps settled on
export const AUDIOBOOK_SEEK_STEP_SECONDS = 30

// Second tap within this window seeks, and the same window holds a burst together into one jump
export const TAP_WINDOW_MS = 350

// Share of the width on either edge that seeks, leaving the middle for the controls
const ZONE_FRACTION = 0.35

// Taps this close to the bottom belong to the scrubber and its buttons, easy to reach past when the controls are hidden
const BOTTOM_RESERVE_PX = 88

const SCENE_AFTER_CREDITS_SECONDS = 10

// Lands behind the credits when a scene follows them, and at the end of the file otherwise
export function outroSkipTarget(outroEnd: number, duration: number): number {
  return duration - outroEnd > SCENE_AFTER_CREDITS_SECONDS ? outroEnd : duration
}

export type SeekZone = 'back' | 'forward' | 'none'

// Measures y from the top of the same box
export function seekZoneFor(x: number, y: number, width: number, height: number): SeekZone {
  if (width <= 0) return 'none'
  if (height > 0 && y > height - BOTTOM_RESERVE_PX) return 'none'
  const fraction = x / width
  if (fraction <= ZONE_FRACTION) return 'back'
  if (fraction >= 1 - ZONE_FRACTION) return 'forward'
  return 'none'
}

// offset is in seconds, negative when seeking back and zero outside a burst
export interface TapSeek {
  offset: number
  zone: SeekZone
  lastAt: number
}

export const NO_TAP_SEEK: TapSeek = { offset: 0, zone: 'none', lastAt: 0 }

// Tap in the other zone turns the jump around rather than cancelling against it, which is what a viewer correcting an overshoot means
export function accumulateTap(state: TapSeek, zone: SeekZone, now: number): TapSeek {
  if (zone === 'none') return NO_TAP_SEEK
  const continued = state.zone === zone && now - state.lastAt <= TAP_WINDOW_MS
  const step = zone === 'back' ? -SEEK_STEP_SECONDS : SEEK_STEP_SECONDS
  return { offset: continued ? state.offset + step : step, zone, lastAt: now }
}

// First tap of a burst belongs to the controls, not to seeking
export function isDoubleTap(state: TapSeek, now: number): boolean {
  return state.lastAt > 0 && now - state.lastAt <= TAP_WINDOW_MS
}

// Returns the time to remember for the next click, which is 0 after a pair so a third click starts a new one
export function mouseClick(lastAt: number, now: number): { double: boolean; lastAt: number } {
  const double = lastAt > 0 && now - lastAt <= TAP_WINDOW_MS
  return { double, lastAt: double ? 0 : now }
}

export function clampToDuration(seconds: number, duration: number): number {
  if (!Number.isFinite(seconds) || seconds < 0) return 0
  if (duration <= 0) return seconds
  return Math.min(seconds, duration)
}
