// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Tests that a browser keeps the progress it could not send

import assert from 'node:assert/strict'
import test, { after } from 'node:test'
import { api, getSessionScope } from '@/lib/api'
import { flushProgressQueue, getQueuedProgress } from '@/lib/offline/progressQueue'
import { reportPlayback, setPlaybackReporterOffline } from '@/lib/offline/playbackReporter'

const KEY = 'matinee.progressQueue'
const store = new Map([['user', JSON.stringify({ id: 'viewer' })], ['token', 'token']])
Object.assign(globalThis, {
  localStorage: {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => store.set(key, value),
    removeItem: (key: string) => store.delete(key),
  },
  window: { location: { origin: 'https://reporter.test', port: '' } },
})
store.set(KEY, JSON.stringify({ version: 1, scopes: { [getSessionScope()!]: {
  earlier: { media_file_id: 'earlier', current_time_seconds: 700, watched: false, client_timestamp: new Date().toISOString() },
} } }))
const original = { put: api.put, post: api.post }
after(() => {
  Object.assign(api, original)
  Reflect.deleteProperty(globalThis, 'window')
  Reflect.deleteProperty(globalThis, 'localStorage')
})

test('progress kept by an earlier visit is still waiting after a reload', async () => {
  assert.equal((await getQueuedProgress('earlier'))?.current_time_seconds, 700)
})

test('a report the server never got is kept in the browser and delivered once it answers', async () => {
  api.put = (async () => { throw new Error('Network Error') }) as typeof api.put
  assert.equal(await reportPlayback({ media_file_id: 'film', current_time_seconds: 1200, watched: false, stopped: true }), undefined)
  const kept = Object.values(JSON.parse(store.get(KEY)!).scopes)[0] as Record<string, { current_time_seconds: number; stopped?: boolean }>
  assert.equal(kept.film.current_time_seconds, 1200)
  assert.equal(kept.film.stopped, undefined)
  const sent: string[] = []
  api.post = (async (_url: string, body: { entries: { media_file_id: string }[] }) => {
    sent.push(...body.entries.map((entry) => entry.media_file_id))
    return { data: {} }
  }) as typeof api.post
  assert.equal(await flushProgressQueue(), true)
  assert.deepEqual(sent.sort(), ['earlier', 'film'])
  assert.equal(store.has(KEY), false)
})

test('a browser that knows the server is away asks nothing and keeps the report', async () => {
  let asked = 0
  api.put = (async () => { asked++; return { data: {} } }) as typeof api.put
  setPlaybackReporterOffline(true)
  try {
    await reportPlayback({ media_file_id: 'film', current_time_seconds: 1300, watched: false })
  } finally { setPlaybackReporterOffline(false) }
  assert.equal(asked, 0)
  assert.equal((await getQueuedProgress('film'))?.current_time_seconds, 1300)
})
