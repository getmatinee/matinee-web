// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Offline progress must survive updates made while a batch is being delivered

import assert from 'node:assert/strict'
import test, { beforeEach, afterEach } from 'node:test'
import { api, getSessionScope } from '@/lib/api'
import { flushProgressQueue, getQueuedProgress, queueProgress } from '@/lib/offline/progressQueue'

const store = new Map<string, string>()
beforeEach(() => {
  store.set('user', JSON.stringify({ id: 'queue-user' }))
  store.set('token', 'queue-token')
  Object.assign(globalThis, {
    localStorage: { getItem: (key: string) => store.get(key) ?? null, setItem: (key: string, value: string) => store.set(key, value), removeItem: (key: string) => store.delete(key) },
    window: { location: { origin: 'https://queue.test', port: '' } },
  })
})
afterEach(() => {
  Reflect.deleteProperty(globalThis, 'window')
  Reflect.deleteProperty(globalThis, 'localStorage')
})

test('a batch acknowledgement preserves newer progress for the same file', async () => {
  const originalPost = api.post
  try {
    await queueProgress({ media_file_id: 'film', current_time_seconds: 10, watched: false }, getSessionScope())
    api.post = (async () => {
      await queueProgress({ media_file_id: 'film', current_time_seconds: 20, watched: false }, getSessionScope())
      await queueProgress({ media_file_id: 'other', current_time_seconds: 5, watched: false }, getSessionScope())
      return { data: {} }
    }) as typeof api.post
    assert.equal(await flushProgressQueue(), true)
    assert.equal((await getQueuedProgress('film'))?.current_time_seconds, 20)
    assert.equal((await getQueuedProgress('other'))?.current_time_seconds, 5)
    api.post = (async () => ({ data: {} })) as typeof api.post
    assert.equal(await flushProgressQueue(), true)
    assert.equal(await getQueuedProgress('film'), undefined)
    assert.equal(await getQueuedProgress('other'), undefined)
  } finally {
    api.post = originalPost
  }
})

test('large queues respect the server limit of 200 entries per batch', async () => {
  const originalPost = api.post
  const sizes: number[] = []
  try {
    for (let i = 0; i < 450; i++) {
      await queueProgress({ media_file_id: `batch-${i}`, current_time_seconds: i, watched: false }, getSessionScope())
    }
    api.post = (async (_url: string, data: { entries: unknown[] }) => {
      sizes.push(data.entries.length)
      assert.ok(data.entries.length <= 200)
      return { data: {} }
    }) as typeof api.post
    assert.equal(await flushProgressQueue(), true)
    assert.deepEqual(sizes, [200, 200, 50])
    assert.equal(await getQueuedProgress('batch-449'), undefined)
  } finally {
    api.post = originalPost
  }
})

test('switching account while a batch is outstanding leaves the other queue untouched', async () => {
  const originalPost = api.post
  try {
    const first = getSessionScope()!
    await queueProgress({ media_file_id: 'shared', current_time_seconds: 10, watched: false }, first)
    api.post = (async (_url: string, _body: unknown, config: any) => {
      assert.equal(config.expectedSession.scope, first)
      assert.equal(config.expectedSession.token, 'queue-token')
      store.set('user', JSON.stringify({ id: 'other-user' }))
      store.set('token', 'other-token')
      await queueProgress({ media_file_id: 'shared', current_time_seconds: 90, watched: false }, getSessionScope())
      return { data: {} }
    }) as typeof api.post
    assert.equal(await flushProgressQueue(), true)
    assert.equal((await getQueuedProgress('shared'))?.current_time_seconds, 90)
    store.set('user', JSON.stringify({ id: 'queue-user' }))
    assert.equal(await getQueuedProgress('shared'), undefined)
  } finally { api.post = originalPost }
})

test('fallback skips a deleted file and checkpoints accepted entries before a later outage', async () => {
  const originalPost = api.post
  const originalPut = api.put
  try {
    const scope = getSessionScope()
    for (const id of ['deleted', 'accepted', 'retry']) {
      await queueProgress({ media_file_id: id, current_time_seconds: 20, watched: false }, scope)
    }
    api.post = (async () => { throw { response: { status: 404, data: { error: 'Media file not found' } } } }) as typeof api.post
    api.put = (async (_url: string, body: any) => {
      if (body.media_file_id === 'deleted') throw { response: { status: 404, data: { error: 'Media file not found' } } }
      if (body.media_file_id === 'retry') throw { response: { status: 503 } }
      return { data: {} }
    }) as typeof api.put
    assert.equal(await flushProgressQueue(), false)
    assert.equal(await getQueuedProgress('deleted'), undefined)
    assert.equal(await getQueuedProgress('accepted'), undefined)
    assert.ok(await getQueuedProgress('retry'))
  } finally { api.post = originalPost; api.put = originalPut }
})

test('a proxy page answering 404 for a stopped server keeps every queued report', async () => {
  const originalPost = api.post
  const originalPut = api.put
  try {
    const scope = getSessionScope()
    await queueProgress({ media_file_id: 'proxied', current_time_seconds: 30, watched: false }, scope)
    api.post = (async () => { throw { response: { status: 404, data: '<html>Not Found</html>' } } }) as typeof api.post
    api.put = (async () => { throw { response: { status: 404, data: '<html>Not Found</html>' } } }) as typeof api.put
    assert.equal(await flushProgressQueue(), false)
    assert.equal((await getQueuedProgress('proxied'))?.current_time_seconds, 30)
  } finally { api.post = originalPost; api.put = originalPut }
})

test('a queued report is delivered under the attempt it was recorded with', async () => {
  const originalPost = api.post
  const sent: { media_file_id: string; attempt_id?: string }[] = []
  try {
    const scope = getSessionScope()
    await queueProgress({ media_file_id: 'film', current_time_seconds: 30, watched: false, attempt_id: 'attempt-1' }, scope)
    await queueProgress({ media_file_id: 'sequel', current_time_seconds: 5, watched: false, attempt_id: 'attempt-2' }, scope)
    api.post = (async (_url: string, data: { entries: typeof sent }) => {
      sent.push(...data.entries)
      return { data: {} }
    }) as typeof api.post
    assert.equal(await flushProgressQueue(), true)
    assert.deepEqual(
      sent.filter((entry) => entry.attempt_id).map((entry) => [entry.media_file_id, entry.attempt_id]),
      [['film', 'attempt-1'], ['sequel', 'attempt-2']],
    )
  } finally { api.post = originalPost }
})
