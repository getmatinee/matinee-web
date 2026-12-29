// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Music queue rules, meaning the play order around a shuffle, the book exceptions, ReplayGain and the sleep timer
import type {
  MusicTrack,
  ShuffleMode,
  SleepTimerSetting,
  SleepTimerState,
} from '@/lib/audio/engine'
import { nextQueueIndex, type RepeatMode } from '@/lib/queueAdvance'

export function shuffleArray<T>(arr: T[]): T[] {
  const copy = [...arr]
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[copy[i], copy[j]] = [copy[j], copy[i]]
  }
  return copy
}

// Keeps the exact track object attached to the player, and a track missing from the new order stays in front of it
export function queueAround(
  order: MusicTrack[],
  current: MusicTrack,
  moveToFront: boolean,
): { queue: MusicTrack[]; index: number } {
  const idx = order.findIndex((t) => t.mediaFileId === current.mediaFileId)
  if (idx < 0) return { queue: [current, ...order], index: 0 }
  const next = [...order]
  next[idx] = current
  if (!moveToFront) return { queue: next, index: idx }
  next.splice(idx, 1)
  next.unshift(current)
  return { queue: next, index: 0 }
}

export function isAudiobookTrack(track: MusicTrack | null | undefined): boolean {
  return track?.mediaType === 'audiobook'
}

export function shuffleModeForTrack(mode: ShuffleMode, track: MusicTrack | null): ShuffleMode {
  return isAudiobookTrack(track) ? 'off' : mode
}

export function repeatModeForTrack(mode: RepeatMode, track: MusicTrack | null): RepeatMode {
  return isAudiobookTrack(track) ? 'off' : mode
}

export function shouldShuffleIncoming(mode: ShuffleMode, incoming: MusicTrack | undefined): boolean {
  return mode === 'album' && !isAudiobookTrack(incoming)
}

// The track worth minting a stream session for while this one plays, or null when there is none
export function prefetchIndex(repeat: RepeatMode, index: number, length: number): number | null {
  const next = nextQueueIndex(repeat, index, length)
  return next === index ? null : next
}

// Whole albums are levelled per album so their quiet tracks stay quiet, mixed queues per track
export function replayGainDb(
  queue: MusicTrack[],
  current: MusicTrack | null,
  leveling: boolean,
): number | null {
  if (!leveling || !current) return null
  const singleAlbum = queue.length > 0 && queue.every((q) => q.albumId === queue[0].albumId)
  const gain = singleAlbum
    ? (current.replaygainAlbumGain ?? current.replaygainTrackGain)
    : (current.replaygainTrackGain ?? current.replaygainAlbumGain)
  return gain ?? null
}

// Attenuation only, since amplifying past the player's own ceiling would clip
export function replayGainFactor(db: number | null): number {
  return db == null ? 1 : Math.min(1, Math.pow(10, db / 20))
}

export function sleepTimerFromSetting(
  setting: SleepTimerSetting,
  now: number,
): SleepTimerState | null {
  if (setting === null) return null
  if (setting === 'track') return { kind: 'track' }
  return { kind: 'minutes', endsAt: now + setting * 60_000 }
}

// Minutes form is caught by the position tick, so only the track form answers at the end of a track
export function sleepTimerElapsed(
  timer: SleepTimerState | null,
  at: { now: number; ended: boolean },
): boolean {
  if (!timer) return false
  if (timer.kind === 'track') return at.ended
  return !at.ended && at.now >= timer.endsAt
}
