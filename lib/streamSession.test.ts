// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Tests for the session cache and offline playback

import assert from 'node:assert/strict'
import test from 'node:test'
import { api } from '@/lib/api'
import { localFileUrl, localSubtitleSources, StreamSessionCache } from '@/lib/streamSession'

const settled = () => new Promise((resolve) => setImmediate(resolve))

test('prewarming snapshots the selected tracks and releases an invalidated pending session', async () => {
  const original = api.request
  const calls: { method?: string; url?: string; data?: unknown }[] = []
  let complete!: (result: unknown) => void
  api.request = ((config: { method?: string; url?: string; data?: unknown }) => {
    calls.push(config)
    if (config.method === 'POST') return new Promise<unknown>((resolve) => { complete = resolve })
    return Promise.resolve({ data: {} })
  }) as typeof api.request
  try {
    let subtitleIndex = 3
    const cache = new StreamSessionCache({ request: () => ({ quality: 'original', subtitle_track_index: subtitleIndex, audio_track_index: 2 }), onError: () => {} })
    const pending = cache.ensure('episode')
    subtitleIndex = 7
    await settled()
    assert.deepEqual(calls[0].data, { media_file_id: 'episode', quality: 'original', subtitle_track_index: 3, audio_track_index: 2 })
    cache.release('episode')
    complete({ data: { session_id: 'obsolete', url: '/stream/obsolete', format: 'hls' } })
    await pending
    await settled()
    assert.equal(calls.at(-1)?.url, '/stream/sessions/obsolete')
    assert.equal(cache.take('episode'), undefined)
    const fresh = cache.ensure('episode')
    await settled()
    assert.equal((calls.at(-1)?.data as { subtitle_track_index: number }).subtitle_track_index, 7)
    complete({ data: { session_id: 'fresh', url: '/stream/fresh', format: 'hls' } })
    assert.equal(cache.take('episode'), fresh)
    assert.equal((await fresh)?.sessionId, 'fresh')
  } finally {
    api.request = original
  }
})

test('an obsolete prewarm failure cannot remove a replacement for the same file', async () => {
  const original = api.request
  const pending: { resolve: (result: unknown) => void; reject: (error: Error) => void }[] = []
  api.request = (() => new Promise<unknown>((resolve, reject) => { pending.push({ resolve, reject }) })) as typeof api.request
  try {
    const errors: unknown[] = []
    const cache = new StreamSessionCache({ request: () => ({ quality: 'original' }), onError: (error) => { errors.push(error) } })
    const stale = cache.ensure('episode')
    await Promise.resolve()
    cache.release('episode')
    const fresh = cache.ensure('episode')
    await Promise.resolve()
    pending[0].reject(new Error('obsolete request failed'))
    assert.equal(await stale, null)
    assert.deepEqual(errors, [])
    assert.equal(cache.take('episode'), fresh)
    pending[1].resolve({ data: { session_id: 'fresh', url: '/stream/fresh' } })
    assert.equal((await fresh)?.sessionId, 'fresh')
  } finally {
    api.request = original
  }
})

const localMedia = async (path: string) => `http://127.0.0.1:4000/token/${path}`
const capacitorFile = async (path: string) => `https://localhost/_capacitor_file_/data/${path}`
const none = async () => null

test('a downloaded file plays from LocalMedia whenever the plugin answers', async () => {
  assert.equal(await localFileUrl('matinee/media/s-f.mp4', localMedia, capacitorFile), 'http://127.0.0.1:4000/token/matinee/media/s-f.mp4')
})

test('without LocalMedia the Capacitor file URL is the fallback, and with neither there is no local source', async () => {
  assert.equal(await localFileUrl('matinee/media/s-f.mp4', none, capacitorFile), 'https://localhost/_capacitor_file_/data/matinee/media/s-f.mp4')
  assert.equal(await localFileUrl('matinee/media/s-f.mp4', none, none), null)
})

test('only subtitle files on the device are offered, each with its own URL', async () => {
  const sources = await localSubtitleSources([
    { language: 'eng', title: 'English', forced: false, default: true, localPath: 'matinee/media/s-f.3.vtt' },
    { language: 'ger', title: 'Deutsch', forced: true, default: false },
    { language: '', title: '', forced: false, default: false, localPath: 'matinee/media/s-f.5.vtt' },
  ], localMedia)
  assert.deepEqual(sources, [
    { index: 0, language: 'eng', title: 'English', forced: false, url: 'http://127.0.0.1:4000/token/matinee/media/s-f.3.vtt' },
    { index: 1, language: 'und', title: '', forced: false, url: 'http://127.0.0.1:4000/token/matinee/media/s-f.5.vtt' },
  ])
})

test('a subtitle that cannot be resolved is left out instead of failing the video', async () => {
  const sources = await localSubtitleSources([
    { language: 'eng', localPath: 'matinee/media/s-f.3.vtt' },
    { language: 'fre', localPath: 'matinee/media/s-f.4.vtt' },
  ], async (path) => {
    if (path.endsWith('.3.vtt')) throw new Error('gone')
    return localMedia(path)
  })
  assert.deepEqual(sources.map((source) => source.language), ['fre'])
  assert.deepEqual(await localSubtitleSources(undefined, localMedia), [])
})

test('a session of a file known to be damaged says where it ends', async () => {
  const original = api.request
  let data: Record<string, unknown> = { session_id: 'cut', url: '/stream/cut', format: 'hls', damaged_at_seconds: 1234 }
  api.request = (() => Promise.resolve({ data })) as typeof api.request
  try {
    const cache = new StreamSessionCache({ request: () => ({ quality: 'original' }), onError: () => {} })
    assert.equal((await cache.ensure('cut'))?.damagedAt, 1234)
    data = { session_id: 'whole', url: '/stream/whole', format: 'hls' }
    assert.equal((await cache.ensure('whole'))?.damagedAt, null)
  } finally { api.request = original }
})
