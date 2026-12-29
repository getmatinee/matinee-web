// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Jump bar letters of a title, which skip the leading articles the server sort skips

// In sync with sortExpr in media.go. Italian "i" stays out, or "I Am Legend" sorts under A
const STRIP_PREFIX =
  /^(?:(?:the|a|an|der|die|das|ein|eine|le|la|les|un|une|des|il|lo|gli|el|los|las|uno|una|unos|unas)\s+|(?:l|un)['’]\s*)/i

export function getSortLetter(title: string): string {
  const trimmed = (title || '').trim()
  if (!trimmed) return '#'

  let normalized = trimmed.replace(STRIP_PREFIX, '').trim()
  if (!normalized) normalized = trimmed

  const first = normalized.charAt(0).toUpperCase()
  if (first >= 'A' && first <= 'Z') return first
  return '#'
}

// Grouped audiobook listings are ordered on the raw title, so their jump letters skip the article stripping
export function getRawSortLetter(title: string): string {
  const first = (title || '').trim().charAt(0).toUpperCase()
  return first >= 'A' && first <= 'Z' ? first : '#'
}

export const JUMP_LETTERS = ['#', ...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('')]

// Sparse while pages load, so an unloaded slot is skipped rather than ending the walk
export function buildLetterIndex(
  items: ({ title: string } | null)[],
  letterOf: (title: string) => string,
): Map<string, number> {
  const map = new Map<string, number>()
  for (let index = 0; index < items.length; index++) {
    const item = items[index]
    if (!item) continue
    const letter = letterOf(item.title)
    if (!map.has(letter)) map.set(letter, index)
  }
  return map
}
