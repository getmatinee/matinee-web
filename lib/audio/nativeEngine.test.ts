// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Tests for the native music player

import assert from 'node:assert/strict'
import test from 'node:test'

import { mergeEngineState, nativeErrorFrom, restoredState, sleepTimerPayload } from '@/lib/audio/nativeEngine'
import type { AudioEngineState, MusicTrack } from '@/lib/audio/engine'

const idle: AudioEngineState = {
  isPlaying: false,
  index: 0,
  positionSeconds: 0,
  durationSeconds: 0,
  loading: false,
  repeatMode: 'off',
  shuffleMode: 'off',
  error: null,
}

test('a position update carries the previous failure, not a new one', () => {
  const failed = mergeEngineState(idle, { isPlaying: false, error: { kind: 'stream' } }, 1)
  assert.deepEqual(failed.error, { kind: 'stream' })
  const ticked = mergeEngineState(failed, { isPlaying: true, positionSeconds: 12 }, 1)
  assert.equal(ticked.error, failed.error)
  assert.equal(ticked.positionSeconds, 12)
})

test('every reported failure is a fresh object', () => {
  const first = mergeEngineState(idle, { error: { kind: 'expired' } }, 1)
  const second = mergeEngineState(first, { error: { kind: 'expired' } }, 1)
  assert.notEqual(first.error, second.error)
})

test('the stream limit keeps the number the toast interpolates', () => {
  assert.deepEqual(nativeErrorFrom({ kind: 'limit', limit: '2' }), { kind: 'limit', limit: '2' })
  assert.deepEqual(nativeErrorFrom({ kind: 'nonsense' }), { kind: 'stream' })
})

// Without the reason an administrative stop reads like a timed-out pause, and a handover would show a failure that never happened
test('the expiry reason survives the native bridge', () => {
  assert.deepEqual(nativeErrorFrom({ kind: 'expired', reason: 'stopped' }), { kind: 'expired', reason: 'stopped' })
  assert.deepEqual(nativeErrorFrom({ kind: 'expired', reason: 'superseded' }), { kind: 'expired', reason: 'superseded' })
  assert.deepEqual(nativeErrorFrom({ kind: 'expired', reason: 'ended' }), { kind: 'expired', reason: 'ended' })
  assert.deepEqual(nativeErrorFrom({ kind: 'expired', reason: 'future-reason' }), { kind: 'expired', reason: 'ended' })
  assert.deepEqual(nativeErrorFrom({ kind: 'expired' }), { kind: 'expired', reason: 'paused' })
})

test('a negative or fractional index never reaches the queue', () => {
  const state = mergeEngineState(idle, { index: -1, positionSeconds: -5 }, 3)
  assert.equal(state.index, 0)
  assert.equal(state.positionSeconds, 0)
})

test('an index past the queue is clamped instead of unmounting the bar', () => {
  const raced = mergeEngineState(idle, { index: 5, positionSeconds: 1 }, 3)
  assert.equal(raced.index, 2)
  const empty = mergeEngineState(idle, { index: 5, positionSeconds: 1 }, 0)
  assert.equal(empty.index, 0)
})

test('a payload that changes nothing returns the previous state object', () => {
  const playing = mergeEngineState(idle, { isPlaying: true, positionSeconds: 12 }, 1)
  const repeated = mergeEngineState(playing, { isPlaying: true, positionSeconds: 12 }, 1)
  assert.equal(repeated, playing)
  const moved = mergeEngineState(playing, { isPlaying: true, positionSeconds: 13 }, 1)
  assert.notEqual(moved, playing)
})

test('the modes ride the report and survive a payload without them', () => {
  const modes = mergeEngineState(idle, { repeatMode: 'one', shuffleMode: 'all' }, 1)
  assert.equal(modes.repeatMode, 'one')
  assert.equal(modes.shuffleMode, 'all')
  const bare = mergeEngineState(modes, { positionSeconds: 3 }, 1)
  assert.equal(bare.repeatMode, 'one')
  assert.equal(bare.shuffleMode, 'all')
})

test('the sleep timer travels as its kind and its deadline', () => {
  assert.deepEqual(sleepTimerPayload(null), { kind: '', endsAt: 0 })
  assert.deepEqual(sleepTimerPayload({ kind: 'track' }), { kind: 'track', endsAt: 0 })
  assert.deepEqual(sleepTimerPayload({ kind: 'minutes', endsAt: 1234 }), {
    kind: 'minutes',
    endsAt: 1234,
  })
})

const track = (id: string, durationSeconds?: number): MusicTrack => ({
  mediaFileId: id,
  trackTitle: id,
  albumId: 'album',
  albumTitle: 'Album',
  durationSeconds,
})

test('a duration the player has not learned yet falls back to the catalog', () => {
  const idle_ = mergeEngineState(idle, { positionSeconds: 42, durationSeconds: 0 }, 1, 180)
  assert.equal(idle_.durationSeconds, 180)
  const known = mergeEngineState(idle, { positionSeconds: 42, durationSeconds: 181.5 }, 1, 180)
  assert.equal(known.durationSeconds, 181.5)
  const unknown = mergeEngineState(idle, { positionSeconds: 42 }, 1)
  assert.equal(unknown.durationSeconds, 0)
})

test('a restored queue comes back paused on its track with the saved position and its length', () => {
  const playing = { ...idle, isPlaying: true, loading: true, error: { kind: 'stream' as const } }
  const state = restoredState(playing, [track('a', 200), track('b', 300)], 1, 73)
  assert.equal(state.isPlaying, false)
  assert.equal(state.loading, false)
  assert.equal(state.error, null)
  assert.equal(state.index, 1)
  assert.equal(state.positionSeconds, 73)
  assert.equal(state.durationSeconds, 300)
})

test('a restored track without a length and a negative position read as zero', () => {
  const state = restoredState(idle, [track('a')], 0, -4)
  assert.equal(state.positionSeconds, 0)
  assert.equal(state.durationSeconds, 0)
})
