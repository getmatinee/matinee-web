// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Turns the bytes sent per minute into a rate and picks an axis whose half is a round number too

export function megabits(bytesPerMinute: number): number {
  return (bytesPerMinute * 8) / 60 / 1e6
}

const TOPS = [2, 4, 6, 8, 10]

export function rateAxisTop(peak: number): number {
  let unit = 1
  while (peak > 10 * unit) unit *= 10
  return (TOPS.find((top) => top * unit >= peak) ?? 10) * unit
}
