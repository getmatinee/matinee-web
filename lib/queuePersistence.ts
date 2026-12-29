// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Persists the music queue so a reload brings the mini bar back paused on its track. The per-file progress endpoint holds the position

import type { AudioEngine, MusicTrack, ShuffleMode } from '@/lib/audio/engine'

export interface PersistedQueue {
  queue: MusicTrack[]
  orderedQueue: MusicTrack[]
  index: number
  shuffleMode: ShuffleMode
}

const STORAGE_KEY = 'matinee.playback.queue'

// Library shuffles run to thousands of tracks, and a listener reaches no further than this window before the next write
export const QUEUE_PERSIST_LIMIT = 500

const TRACK_FIELDS: Array<keyof MusicTrack> = [
  'mediaFileId',
  'trackTitle',
  'artist',
  'trackNumber',
  'discNumber',
  'albumId',
  'albumTitle',
  'posterUrl',
  'libraryId',
  'durationSeconds',
  'mediaType',
  'replaygainTrackGain',
  'replaygainAlbumGain',
]

function isShuffleMode(value: unknown): value is ShuffleMode {
  return value === 'off' || value === 'album' || value === 'all'
}

function isOptional(value: unknown, type: 'string' | 'number'): boolean {
  return value === undefined || typeof value === type
}

function parseTrack(raw: unknown): MusicTrack | null {
  if (!raw || typeof raw !== 'object') return null
  const t = raw as Record<string, unknown>
  if (typeof t.mediaFileId !== 'string' || t.mediaFileId === '') return null
  if (typeof t.trackTitle !== 'string' || typeof t.albumId !== 'string' || typeof t.albumTitle !== 'string') {
    return null
  }
  for (const field of ['artist', 'posterUrl', 'libraryId', 'mediaType'] as const) {
    if (!isOptional(t[field], 'string')) return null
  }
  for (const field of ['trackNumber', 'discNumber', 'durationSeconds', 'replaygainTrackGain', 'replaygainAlbumGain'] as const) {
    if (!isOptional(t[field], 'number')) return null
  }
  const track: Record<string, unknown> = {}
  for (const field of TRACK_FIELDS) {
    if (t[field] !== undefined) track[field] = t[field]
  }
  return track as unknown as MusicTrack
}

function parseTracks(raw: unknown): MusicTrack[] | null {
  if (!Array.isArray(raw)) return null
  const tracks: MusicTrack[] = []
  for (const item of raw) {
    const track = parseTrack(item)
    if (!track) return null
    tracks.push(track)
  }
  return tracks
}

function stripTrack(track: MusicTrack): MusicTrack {
  const out: Record<string, unknown> = {}
  for (const field of TRACK_FIELDS) {
    if (track[field] !== undefined) out[field] = track[field]
  }
  return out as unknown as MusicTrack
}

// Keeps the window around the playing track and the ordered queue's head, so the payload stays bounded whatever the shuffle pool
export function boundQueue(state: PersistedQueue, limit = QUEUE_PERSIST_LIMIT): PersistedQueue {
  const index = Math.min(Math.max(state.index, 0), Math.max(state.queue.length - 1, 0))
  if (state.queue.length <= limit && state.orderedQueue.length <= limit) return { ...state, index }
  const start = Math.max(0, Math.min(index - Math.floor(limit / 2), state.queue.length - limit))
  return {
    queue: state.queue.slice(start, start + limit),
    orderedQueue: state.orderedQueue.slice(0, limit),
    index: index - start,
    shuffleMode: state.shuffleMode,
  }
}

export function serializeQueue(state: PersistedQueue): string {
  const bounded = boundQueue(state)
  return JSON.stringify({
    queue: bounded.queue.map(stripTrack),
    orderedQueue: bounded.orderedQueue.map(stripTrack),
    index: bounded.index,
    shuffleMode: bounded.shuffleMode,
  })
}

// Corrupt entries are dropped whole rather than restored half
export function parseQueue(raw: string | null | undefined): PersistedQueue | null {
  if (!raw) return null
  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  } catch {
    return null
  }
  if (!parsed || typeof parsed !== 'object') return null
  const p = parsed as Record<string, unknown>
  const queue = parseTracks(p.queue)
  const orderedQueue = parseTracks(p.orderedQueue)
  if (!queue || !orderedQueue || queue.length === 0) return null
  if (typeof p.index !== 'number' || !Number.isInteger(p.index) || p.index < 0 || p.index >= queue.length) {
    return null
  }
  if (!isShuffleMode(p.shuffleMode)) return null
  return { queue, orderedQueue, index: p.index, shuffleMode: p.shuffleMode }
}

// An engine that leaves restoreQueue out never reads a saved queue back, so nothing is kept for it
export function persistsQueue(engine: Pick<AudioEngine, 'restoreQueue'>): boolean {
  return typeof engine.restoreQueue === 'function'
}

// Engines that cannot put a saved queue back wait for their own, so adopting the order first would strand playback
export function shouldAdoptSavedOrder(
  saved: PersistedQueue,
  liveTrack: MusicTrack | undefined,
  engine: Pick<AudioEngine, 'restoreQueue'>,
): boolean {
  if (liveTrack) return saved.queue.some((t) => t.mediaFileId === liveTrack.mediaFileId)
  return persistsQueue(engine)
}

export function readPersistedQueue(owner: string | null): PersistedQueue | null {
  if (typeof window === 'undefined' || !owner) return null
  try {
    const stored = JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? 'null')
    return stored?.owner === owner ? parseQueue(stored.queue) : null
  } catch {
    return null
  }
}

export function writePersistedQueue(state: PersistedQueue | null, owner: string | null) {
  if (typeof window === 'undefined' || !owner) return
  try {
    if (!state || state.queue.length === 0) {
      const stored = JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? 'null')
      if (stored?.owner === owner) window.localStorage.removeItem(STORAGE_KEY)
      return
    }
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify({ owner, queue: serializeQueue(state) }))
  } catch {
  }
}
