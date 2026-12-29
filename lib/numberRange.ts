// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Clamps a typed number to its numeric input's bounds once the field loses focus, since the browser lets out-of-range values through

export function clampToRange(value: number, min: number, max: number, fallback = min): number {
  if (!Number.isFinite(value)) return fallback
  return Math.min(max, Math.max(min, value))
}

// Null unsets the stored value, which zero would not
export function optionalNumber(text: string): number | null {
  return text.trim() === '' ? null : Number(text)
}

// Reads the bounds off the input so its min and max attributes stay the one declaration. A side without an attribute stays open
export function clampNumberInput(input: { value: string; min: string; max: string }, fallback?: number): number {
  const min = input.min === '' ? -Infinity : Number(input.min)
  const max = input.max === '' ? Infinity : Number(input.max)
  return clampToRange(parseFloat(input.value), min, max, fallback ?? (Number.isFinite(min) ? min : 0))
}
