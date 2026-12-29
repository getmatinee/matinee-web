// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Parses LRC lyrics, with or without timestamps

export interface LrcLine {
  time: number
  text: string
}

export type ParsedLyrics = { synced: true; lines: LrcLine[] } | { synced: false; text: string }

const TIME_TAG = /\[(\d{1,2}):(\d{2})(?:[.:](\d{1,3}))?\]/g
const META_TAG = /^\[(ar|ti|al|by|re|ve|la):/i
const OFFSET_TAG = /^\[offset:\s*([+-]?\d+)\s*\]/i

export function parseLrc(raw: string): ParsedLyrics {
  const lines: LrcLine[] = []
  let offsetMs = 0
  for (const rawLine of raw.split(/\r?\n/)) {
    const line = rawLine.trim()
    if (!line || META_TAG.test(line)) continue
    const offsetMatch = OFFSET_TAG.exec(line)
    if (offsetMatch) {
      offsetMs = Number(offsetMatch[1]) || 0
      continue
    }
    TIME_TAG.lastIndex = 0
    const times: number[] = []
    let match: RegExpExecArray | null
    let lastEnd = 0
    while ((match = TIME_TAG.exec(line)) !== null) {
      if (match.index !== lastEnd) break
      const minutes = Number(match[1])
      const seconds = Number(match[2])
      const fraction = match[3] ? Number(`0.${match[3]}`) : 0
      times.push(minutes * 60 + seconds + fraction)
      lastEnd = TIME_TAG.lastIndex
    }
    if (times.length === 0) continue
    const text = line.slice(lastEnd).trim()
    for (const time of times) {
      lines.push({ time, text })
    }
  }
  if (lines.length >= 2) {
    const shift = offsetMs / 1000
    lines.sort((a, b) => a.time - b.time)
    return {
      synced: true,
      lines: lines.map((l) => ({ time: Math.max(0, l.time - shift), text: l.text })),
    }
  }
  const text = raw.trim()
  return { synced: false, text }
}

// Returns -1 before the first line, and the small lead keeps a line from turning over late on a coarse progress tick
export function activeLrcIndex(lines: LrcLine[], time: number): number {
  let index = -1
  for (const line of lines) {
    if (line.time > time + 0.2) break
    index++
  }
  return index
}
