// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Exercises scoped queue persistence, interrupted flushes and retention

import assert from 'node:assert/strict'
import test from 'node:test'
import { createProgressQueue, createSerialWriter, flushQueued, permanentRejection, progressScope, pruneQueue, QUEUE_MAX_ENTRIES, type ProgressDocument, type QueuedProgress } from '@/lib/offline/progressQueueCore'

function deferred<T>() {
  let resolve!: (value: T) => void
  let reject!: (error: Error) => void
  const promise = new Promise<T>((yes, no) => { resolve = yes; reject = no })
  return { promise, resolve, reject }
}

const entry = (id: string, seconds = 1) => ({ media_file_id: id, current_time_seconds: seconds, watched: false })
const queued = (id: string, time = Date.now()): QueuedProgress => ({ ...entry(id), client_timestamp: new Date(time).toISOString() })
const turn = () => new Promise<void>((resolve) => setImmediate(resolve))

test('server and user identity are stable across URL spelling and distinct across accounts', () => {
  assert.equal(progressScope('https://SERVER.test:443/api/', 'user'), progressScope('https://server.test', 'user'))
  assert.equal(progressScope('https://SERVER.test:443//api/', 'user'), progressScope('https://server.test', 'user'))
  assert.notEqual(progressScope('https://server.test', 'a'), progressScope('https://server.test', 'b'))
  assert.notEqual(progressScope('https://a.test', 'a'), progressScope('https://b.test', 'a'))
  assert.notEqual(progressScope('https://server.test/a', 'a'), progressScope('https://server.test/b', 'a'))
  assert.equal(progressScope('https://server.test', ''), null)
  assert.equal(progressScope('file:///media', 'user'), null)
})

test('concurrent loading is shared and delayed writes cannot overwrite newer progress', async () => {
  const read = deferred<unknown>()
  const firstWrite = deferred<void>()
  let reads = 0
  const writes: ProgressDocument[] = []
  const queue = createProgressQueue({ read: () => { reads++; return read.promise }, write: async (doc) => {
    writes.push(doc)
    if (writes.length === 1) await firstWrite.promise
  } })
  const first = queue.enqueue('owner', entry('film', 10))
  const second = queue.enqueue('owner', entry('film', 20))
  read.resolve(null)
  await turn()
  assert.equal(reads, 1)
  assert.equal(writes.length, 1)
  assert.equal(writes[0].scopes.owner.film.current_time_seconds, 10)
  firstWrite.resolve()
  await Promise.all([first, second])
  assert.equal(writes.length, 2)
  assert.equal(writes[1].scopes.owner.film.current_time_seconds, 20)
  assert.ok(writes[1].scopes.owner.film.client_timestamp > writes[0].scopes.owner.film.client_timestamp)
})

test('serial writes remain blocked when a caller stops waiting, and recover after rejection', async () => {
  const blocked = deferred<void>()
  const values: number[] = []
  const write = createSerialWriter(async (value: number) => {
    values.push(value)
    if (value === 1) await blocked.promise
  })
  const first = write(1)
  await turn()
  await Promise.race([first, Promise.resolve()])
  const next = write(2)
  await turn()
  assert.deepEqual(values, [1])
  blocked.reject(new Error('storage unavailable'))
  await assert.rejects(first)
  await next
  assert.deepEqual(values, [1, 2])
})

test('failed reads are retried and unidentified old progress is never adopted', async () => {
  let reads = 0
  const queue = createProgressQueue({ read: async () => {
    if (++reads === 1) throw new Error('read failed')
    return { film: queued('film') }
  }, write: async () => {} })
  await assert.rejects(queue.get('new-owner', 'film'))
  assert.equal(await queue.get('new-owner', 'film'), undefined)
  await queue.enqueue('new-owner', entry('film', 20))
  assert.equal((await queue.get('new-owner', 'film'))?.current_time_seconds, 20)
})

test('a flush shares one request and never consumes another owners queue or a newer entry', async () => {
  let stored: ProgressDocument | null = null
  const queue = createProgressQueue({ read: async () => stored, write: async (doc) => { stored = doc } })
  await queue.enqueue('first', entry('film', 10))
  await queue.enqueue('second', entry('film', 90))
  const blocked = deferred<boolean>()
  let requests = 0
  const transport = { batch: async () => { requests++; return blocked.promise }, one: async () => {} }
  const first = queue.flush('first', transport)
  const duplicate = queue.flush('first', transport)
  assert.equal(first, duplicate)
  await turn()
  await queue.enqueue('first', entry('film', 30))
  blocked.resolve(true)
  assert.equal(await first, true)
  assert.equal(requests, 1)
  assert.equal((await queue.get('first', 'film'))?.current_time_seconds, 30)
  const reopened = createProgressQueue({ read: async () => stored, write: async () => {} })
  assert.equal((await reopened.get('second', 'film'))?.current_time_seconds, 90)
  assert.equal((await reopened.get('first', 'film'))?.current_time_seconds, 30)
})

test('acknowledged chunks remain durable when a later chunk fails', async () => {
  const scopes = { owner: Object.fromEntries(Array.from({ length: 450 }, (_, i) => [`f${i}`, queued(`f${i}`)])) }
  let stored: ProgressDocument = { version: 1, scopes }
  const queue = createProgressQueue({ read: async () => structuredClone(stored), write: async (doc) => { stored = doc } })
  let calls = 0
  const result = await queue.flush('owner', { batch: async () => {
    if (++calls === 2) throw new Error('offline')
    return true
  }, one: async () => {} })
  assert.equal(result, false)
  assert.equal(Object.keys(stored.scopes.owner).length, 250)
  const reopened = createProgressQueue({ read: async () => stored, write: async () => {} })
  assert.equal(await reopened.get('owner', 'f0'), undefined)
  assert.ok(await reopened.get('owner', 'f449'))
})

test('fallback acknowledges each accepted or permanently rejected item before a temporary failure', async () => {
  const doc = { a: queued('a'), b: queued('b'), c: queued('c') }
  let disk = structuredClone(doc)
  assert.equal(await flushQueued(doc, {
    batch: async () => false,
    one: async (row) => {
      if (row.media_file_id === 'a') throw { status: 404, refused: true }
      if (row.media_file_id === 'c') throw { status: 429 }
    },
  }, async () => { disk = structuredClone(doc) }), false)
  assert.deepEqual(Object.keys(disk), ['c'])
})

test('a conflict on a single entry drops it and the flush continues', async () => {
  const doc = { a: queued('a', 1000), b: queued('b', 2000) }
  const sent: string[] = []
  assert.equal(await flushQueued(doc, {
    batch: async () => false,
    one: async (row) => {
      sent.push(row.media_file_id)
      if (row.media_file_id === 'a') throw { status: 409, refused: true }
    },
  }), true)
  assert.deepEqual(sent, ['a', 'b'])
  assert.deepEqual(Object.keys(doc), [])
})

test('only an expired token, a timeout and a rate limit are worth retrying', () => {
  for (const status of [400, 403, 404, 409, 410, 422]) assert.equal(permanentRejection({ status, refused: true }), true, `status ${status}`)
  for (const status of [401, 408, 429, 500, 503, undefined]) assert.equal(permanentRejection({ status, refused: true }), false, `status ${status}`)
  assert.equal(permanentRejection(new Error('offline')), false)
})

test('a proxy page answering for a stopped server never drops queued progress', () => {
  for (const status of [403, 404, 410]) assert.equal(permanentRejection({ status, refused: false }), false, `status ${status}`)
  assert.equal(permanentRejection({ status: 404 }), false)
})

test('corrupt, future and expired rows cannot poison a bounded queue', () => {
  const now = Date.now()
  const doc = Object.fromEntries(Array.from({ length: QUEUE_MAX_ENTRIES + 2 }, (_, i) => [`f${i}`, queued(`f${i}`, now - (QUEUE_MAX_ENTRIES + 2 - i) * 1000)]))
  doc.invalid = { ...queued('invalid'), client_timestamp: 'bad-date' }
  doc.future = queued('future', now + 3600000)
  doc.old = queued('old', now - 31 * 86400000)
  pruneQueue(doc, now)
  assert.equal(Object.keys(doc).length, QUEUE_MAX_ENTRIES)
  for (const id of ['invalid', 'future', 'old', 'f0', 'f1']) assert.equal(doc[id], undefined)
})
