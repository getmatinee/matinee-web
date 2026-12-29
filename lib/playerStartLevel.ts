// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Picks the HLS start rung from the player's rendered size, since a just-in-time transcoder cannot prove a link and a bandwidth guess lands on the smallest

// Tallest rung that fits the player height in device pixels, the smallest when none fits, or -1 when no rung carries a height
export function startLevelFor(heights: readonly number[], playerHeight: number): number {
  let best = -1
  let lowest = -1
  for (let i = 0; i < heights.length; i++) {
    const h = heights[i]
    if (!(h > 0)) continue
    if (lowest === -1 || h < heights[lowest]) lowest = i
    if (h <= playerHeight && (best === -1 || h > heights[best])) best = i
  }
  return best === -1 ? lowest : best
}
