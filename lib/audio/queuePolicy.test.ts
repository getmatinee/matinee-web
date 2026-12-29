// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Tests for shuffle, repeat, ReplayGain and the sleep timer

import assert from 'node:assert/strict'
import test from 'node:test'

import {
  prefetchIndex,
  queueAround,
  repeatModeForTrack,
  replayGainDb,
  replayGainFactor,
  shouldShuffleIncoming,
  shuffleModeForTrack,
  sleepTimerElapsed,
  sleepTimerFromSetting,
} from '@/lib/audio/queuePolicy'
import type { MusicTrack } from '@/lib/audio/engine'

function track(id: string, overrides: Partial<MusicTrack> = {}): MusicTrack {
  return {
    mediaFileId: id,
    trackTitle: `Track ${id}`,
    albumId: 'album-1',
    albumTitle: 'Album One',
    ...overrides,
  }
}

test('a track missing from the new order is kept, not dropped', () => {
  const current = track('c')
  const order = [track('a'), track('b')]
  const { queue, index } = queueAround(order, current, true)
  assert.deepEqual(
    queue.map((t) => t.mediaFileId),
    ['c', 'a', 'b'],
  )
  assert.equal(index, 0)
  assert.equal(queue[0], current)
})

test('the playing track survives a reorder as the same object', () => {
  const current = track('b')
  const order = [track('a'), track('b'), track('c')]
  const moved = queueAround(order, current, true)
  assert.equal(moved.index, 0)
  assert.equal(moved.queue[0], current)
  assert.notEqual(moved.queue[0], order[1])
  assert.deepEqual(
    moved.queue.map((t) => t.mediaFileId),
    ['b', 'a', 'c'],
  )

  const inPlace = queueAround(order, current, false)
  assert.equal(inPlace.index, 1)
  assert.equal(inPlace.queue[1], current)
  assert.deepEqual(
    inPlace.queue.map((t) => t.mediaFileId),
    ['a', 'b', 'c'],
  )
})

test('a book never shuffles and never repeats', () => {
  const book = track('b1', { mediaType: 'audiobook' })
  const song = track('s1', { mediaType: 'music' })
  assert.equal(shouldShuffleIncoming('album', book), false)
  assert.equal(shouldShuffleIncoming('album', song), true)
  assert.equal(shouldShuffleIncoming('album', undefined), true)
  assert.equal(shouldShuffleIncoming('all', song), false)
  assert.equal(shouldShuffleIncoming('off', song), false)
  assert.equal(shuffleModeForTrack('all', book), 'off')
  assert.equal(shuffleModeForTrack('all', song), 'all')
  assert.equal(repeatModeForTrack('one', book), 'off')
  assert.equal(repeatModeForTrack('one', song), 'one')
  assert.equal(repeatModeForTrack('one', null), 'one')
})

test('an album played whole levels per album, a mixed queue per track', () => {
  const current = track('a1', { replaygainTrackGain: -8, replaygainAlbumGain: -4 })
  const sameAlbum = [current, track('a2', { replaygainAlbumGain: -4 })]
  const mixed = [current, track('b1', { albumId: 'album-2' })]

  assert.equal(replayGainDb(sameAlbum, current, true), -4)
  assert.equal(replayGainDb(mixed, current, true), -8)
  assert.equal(replayGainDb(sameAlbum, current, false), null)
  assert.equal(replayGainDb(sameAlbum, null, true), null)
})

test('a missing gain falls back to the other one, then to no leveling', () => {
  const albumOnly = track('a1', { replaygainAlbumGain: -6 })
  const trackOnly = track('a1', { replaygainTrackGain: -6 })
  const untagged = track('a1')
  assert.equal(replayGainDb([albumOnly, track('a2', { albumId: 'album-2' })], albumOnly, true), -6)
  assert.equal(replayGainDb([trackOnly], trackOnly, true), -6)
  assert.equal(replayGainDb([untagged], untagged, true), null)
})

test('the gain factor attenuates but never amplifies', () => {
  assert.equal(replayGainFactor(null), 1)
  assert.equal(replayGainFactor(0), 1)
  assert.equal(replayGainFactor(6), 1)
  assert.ok(Math.abs(replayGainFactor(-6) - 0.501) < 0.001)
  assert.ok(Math.abs(replayGainFactor(-20) - 0.1) < 0.001)
})

test('the sleep timer counts minutes from now', () => {
  const now = 1_000_000
  assert.deepEqual(sleepTimerFromSetting(30, now), { kind: 'minutes', endsAt: now + 1_800_000 })
  assert.deepEqual(sleepTimerFromSetting('track', now), { kind: 'track' })
  assert.equal(sleepTimerFromSetting(null, now), null)
})

test('a minutes timer is up on the tick, never on a track end', () => {
  const timer = sleepTimerFromSetting(15, 1_000_000)
  assert.equal(sleepTimerElapsed(timer, { now: 1_899_999, ended: false }), false)
  assert.equal(sleepTimerElapsed(timer, { now: 1_900_000, ended: false }), true)
  assert.equal(sleepTimerElapsed(timer, { now: 1_000_001, ended: true }), false)
  assert.equal(sleepTimerElapsed(timer, { now: 1_900_000, ended: true }), false)
})

test('an end-of-track timer is up only when the track ends', () => {
  const timer = sleepTimerFromSetting('track', 1_000_000)
  assert.equal(sleepTimerElapsed(timer, { now: 9_000_000, ended: false }), false)
  assert.equal(sleepTimerElapsed(timer, { now: 1_000_001, ended: true }), true)
  assert.equal(sleepTimerElapsed(null, { now: 1_000_001, ended: true }), false)
})

test('the prefetch target is the next track, and nothing when the queue ends there', () => {
  assert.equal(prefetchIndex('off', 0, 3), 1)
  assert.equal(prefetchIndex('off', 2, 3), null)
  assert.equal(prefetchIndex('all', 2, 3), 0)
  assert.equal(prefetchIndex('one', 1, 3), null)
  assert.equal(prefetchIndex('all', 0, 1), null)
  assert.equal(prefetchIndex('off', 0, 0), null)
})
