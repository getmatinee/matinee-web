// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Tests for saving and restoring the music queue

import assert from 'node:assert/strict'
import test from 'node:test'

import {
  boundQueue,
  parseQueue,
  persistsQueue,
  serializeQueue,
  shouldAdoptSavedOrder,
  QUEUE_PERSIST_LIMIT,
  readPersistedQueue,
  writePersistedQueue,
} from '@/lib/queuePersistence'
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

test('saved queues reject another owner and an old stop cannot clear the next account', () => {
  const values = new Map<string, string>()
  Object.assign(globalThis, { window: { localStorage: {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => values.set(key, value),
    removeItem: (key: string) => values.delete(key),
  } } })
  const state = { queue: [track('one')], orderedQueue: [track('one')], index: 0, shuffleMode: 'off' as const }
  try {
    writePersistedQueue(state, 'server-a/account-a')
    assert.deepEqual(readPersistedQueue('server-a/account-a'), state)
    assert.equal(readPersistedQueue('server-a/account-b'), null)
    assert.equal(readPersistedQueue('server-b/account-a'), null)
    writePersistedQueue(state, 'server-b/account-b')
    writePersistedQueue(null, 'server-a/account-a')
    assert.deepEqual(readPersistedQueue('server-b/account-b'), state)
    assert.equal(readPersistedQueue(null), null)
  } finally { delete (globalThis as any).window }
})

test('a queue survives the round trip with its order, index and shuffle mode', () => {
  const ordered = [track('a', { artist: 'A', durationSeconds: 120 }), track('b', { posterUrl: '/p.jpg' }), track('c')]
  const state = {
    queue: [ordered[2], ordered[0], ordered[1]],
    orderedQueue: ordered,
    index: 1,
    shuffleMode: 'album' as const,
  }
  const restored = parseQueue(serializeQueue(state))
  assert.deepEqual(restored, state)
})

test('fields the bar does not need are dropped from the payload', () => {
  const raw = { ...track('a'), streamUrl: 'http://x/y', extra: { deep: true } }
  const parsed = parseQueue(serializeQueue({ queue: [raw as MusicTrack], orderedQueue: [], index: 0, shuffleMode: 'off' }))
  assert.deepEqual(parsed?.queue[0], track('a'))
})

test('a corrupt payload restores nothing', () => {
  const cases: Array<[string, string | null]> = [
    ['not json', '{queue'],
    ['empty', ''],
    ['null', null],
    ['no queue', JSON.stringify({ index: 0, shuffleMode: 'off' })],
    ['empty queue', JSON.stringify({ queue: [], orderedQueue: [], index: 0, shuffleMode: 'off' })],
    ['index past the end', JSON.stringify({ queue: [track('a')], orderedQueue: [], index: 1, shuffleMode: 'off' })],
    ['fractional index', JSON.stringify({ queue: [track('a')], orderedQueue: [], index: 0.5, shuffleMode: 'off' })],
    ['unknown shuffle mode', JSON.stringify({ queue: [track('a')], orderedQueue: [], index: 0, shuffleMode: 'random' })],
    ['track without id', JSON.stringify({ queue: [{ trackTitle: 'x', albumId: 'a', albumTitle: 'b' }], orderedQueue: [], index: 0, shuffleMode: 'off' })],
    ['track with a wrong type', JSON.stringify({ queue: [track('a', { durationSeconds: '120' as unknown as number })], orderedQueue: [], index: 0, shuffleMode: 'off' })],
    ['ordered queue with junk', JSON.stringify({ queue: [track('a')], orderedQueue: [42], index: 0, shuffleMode: 'off' })],
  ]
  for (const [name, raw] of cases) {
    assert.equal(parseQueue(raw), null, name)
  }
})

test('a long queue is cut to the window around the playing track', () => {
  const queue = Array.from({ length: 1200 }, (_, i) => track(`t${i}`))
  const bounded = boundQueue({ queue, orderedQueue: queue, index: 900, shuffleMode: 'all' })
  assert.equal(bounded.queue.length, QUEUE_PERSIST_LIMIT)
  assert.equal(bounded.orderedQueue.length, QUEUE_PERSIST_LIMIT)
  assert.equal(bounded.queue[bounded.index].mediaFileId, 't900')
  assert.equal(bounded.queue[0].mediaFileId, 't650')
})

test('the window clamps to the end of the queue', () => {
  const queue = Array.from({ length: 600 }, (_, i) => track(`t${i}`))
  const bounded = boundQueue({ queue, orderedQueue: [], index: 599, shuffleMode: 'all' })
  assert.equal(bounded.queue.length, QUEUE_PERSIST_LIMIT)
  assert.equal(bounded.index, QUEUE_PERSIST_LIMIT - 1)
  assert.equal(bounded.queue[bounded.index].mediaFileId, 't599')
  assert.equal(parseQueue(serializeQueue({ queue, orderedQueue: [], index: 599, shuffleMode: 'all' }))?.index, QUEUE_PERSIST_LIMIT - 1)
})

test('a short queue is kept whole', () => {
  const queue = [track('a'), track('b')]
  const bounded = boundQueue({ queue, orderedQueue: queue, index: 1, shuffleMode: 'off' })
  assert.equal(bounded.queue, queue)
  assert.equal(bounded.index, 1)
})

const htmlEngine = { restoreQueue: () => {} }
const nativeEngine = {}

test('an engine that cannot restore is never written to', () => {
  assert.equal(persistsQueue(nativeEngine), false)
  assert.equal(persistsQueue(htmlEngine), true)
})

test('the saved order waits for the native queue instead of replacing it', () => {
  const saved = { queue: [track('a'), track('b')], orderedQueue: [track('b'), track('a')], index: 0, shuffleMode: 'all' as const }
  assert.equal(shouldAdoptSavedOrder(saved, undefined, nativeEngine), false)
  assert.equal(shouldAdoptSavedOrder(saved, undefined, htmlEngine), true)
})

test('a live track from the saved queue takes its order along on any engine', () => {
  const saved = { queue: [track('a'), track('b')], orderedQueue: [track('b'), track('a')], index: 0, shuffleMode: 'all' as const }
  assert.equal(shouldAdoptSavedOrder(saved, track('b'), nativeEngine), true)
  assert.equal(shouldAdoptSavedOrder(saved, track('z'), nativeEngine), false)
  assert.equal(shouldAdoptSavedOrder(saved, track('z'), htmlEngine), false)
})
