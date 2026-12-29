// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// The incoming track keeps its catalog duration while its stream is loading

import assert from 'node:assert/strict'
import test, { mock } from 'node:test'
import { HtmlAudioEngine } from '@/lib/audio/htmlEngine'
import { StreamSessionCache } from '@/lib/streamSession'
import { api } from '@/lib/api'
import type { AudioEngineState, MusicTrack } from '@/lib/audio/engine'

test('audio sessions advertise codecs so unsupported originals can be converted', async () => {
  const requests: any[] = []
  const post = mock.method(api, 'post', async (_url: string, body: unknown) => {
    requests.push(body)
    return { data: { url: '/api/stream/play?token=test', format: 'audio' } }
  })
  const engine = new HtmlAudioEngine()
  try {
    engine.setQueue([{ mediaFileId: 'alac-file', trackTitle: 'ALAC', albumId: 'album', albumTitle: 'Album' }], 0)
    await new Promise<void>((resolve) => setImmediate(resolve))
    assert.equal(requests.length, 1)
    assert.equal(requests[0].quality, 'original')
    assert.deepEqual(requests[0].audio_codecs, ['aac'])
    assert.deepEqual(requests[0].containers, ['mp4'])
  } finally {
    engine.release()
    post.mock.restore()
  }
})

test('switching tracks resets position and retains the incoming duration during loading', () => {
  const pending = mock.method(StreamSessionCache.prototype, 'ensure', () => new Promise(() => {}))
  const engine = new HtmlAudioEngine()
  const states: AudioEngineState[] = []
  engine.onState((state) => states.push(state))
  const tracks: MusicTrack[] = [180, 240].map((durationSeconds, index) => ({
    mediaFileId: String(index),
    trackTitle: String(index),
    albumId: 'album',
    albumTitle: 'Album',
    durationSeconds,
  }))
  try {
    engine.setQueue(tracks, 0, 42)
    assert.equal(states.at(-1)?.positionSeconds, 42)
    assert.equal(states.at(-1)?.durationSeconds, 180)
    engine.skipTo(1)
    assert.equal(states.at(-1)?.index, 1)
    assert.equal(states.at(-1)?.positionSeconds, 0)
    assert.equal(states.at(-1)?.durationSeconds, 240)
  } finally {
    engine.release()
    pending.mock.restore()
  }
})

class TestAudio extends EventTarget {
  src = ''
  currentTime = 60
  duration = 600
  paused = true
  ended = false
  autoplay = false
  volume = 1
  muted = false
  playbackRate = 1
  error: { code: number } | null = null
  get currentSrc() { return this.src }
  load() { this.paused = true; this.error = null }
  play() {
    this.paused = false
    this.dispatchEvent(new Event('play'))
    return Promise.resolve()
  }
  pause() {
    if (this.paused) return
    this.paused = true
    this.dispatchEvent(new Event('pause'))
  }
  removeAttribute() { this.src = '' }
  remove() {}
}

test('an explicit start seeks the attached audiobook and progress follows the element across queue changes', async () => {
  const audio = new TestAudio()
  const create = mock.method(HtmlAudioEngine.prototype as any, 'createElement', () => audio)
  const post = mock.method(api, 'post', async () => ({ data: { url: '/audio/book', attempt_id: 'book-attempt' } }))
  const positions: number[] = []
  const put = mock.method(api, 'put', async (_path: string, body: { current_time_seconds: number }) => {
    positions.push(body.current_time_seconds)
    return { data: {} }
  })
  const engine = new HtmlAudioEngine()
  const book = { mediaFileId: 'book', trackTitle: 'Chapter', albumId: '1', albumTitle: 'Book', durationSeconds: 600 }
  try {
    engine.setQueue([book], 0, 2)
    engine.play()
    await new Promise<void>((resolve) => setImmediate(resolve))
    audio.pause()
    engine.setQueue([book], 0, 8)
    assert.equal(audio.currentTime, 8)
    engine.play()
    audio.currentTime = 11
    audio.pause()
    await new Promise<void>((resolve) => setImmediate(resolve))
    assert.equal(positions.at(-1), 11)
    engine.setQueue([book], 0)
    assert.equal(audio.currentTime, 11)
    engine.setQueue([book], 0, 0)
    assert.equal(audio.currentTime, 0)
    assert.equal(post.mock.callCount(), 1)
  } finally {
    engine.release()
    create.mock.restore()
    post.mock.restore()
    put.mock.restore()
  }
})

test('audio recovery renews its attempt, title switches retire it and expired playback needs a new play', async () => {
  const audio = new TestAudio()
  const create = mock.method(HtmlAudioEngine.prototype as any, 'createElement', () => audio)
  const requests: any[] = []
  let rejectRenewal = false
  const post = mock.method(api, 'post', async (_path: string, body: any) => {
    requests.push(body)
    if (rejectRenewal && body.previous_attempt_id) {
      throw { response: { status: 409, data: { status: 'expired', reason: 'ended' } } }
    }
    return { data: { url: '/audio/' + body.media_file_id, attempt_id: body.previous_attempt_id || 'attempt-' + requests.length } }
  })
  const put = mock.method(api, 'put', async () => ({ data: {} }))
  const engine = new HtmlAudioEngine()
  const states: AudioEngineState[] = []
  engine.onState((state) => states.push(state))
  const a = { mediaFileId: 'a', trackTitle: 'A', albumId: 'a', albumTitle: 'A', durationSeconds: 600 }
  const b = { ...a, mediaFileId: 'b' }
  const settle = () => new Promise<void>((resolve) => setImmediate(resolve))
  try {
    engine.setQueue([a], 0)
    engine.play()
    await settle()
    audio.pause()
    engine.setQueue([b], 0)
    engine.play()
    await settle()
    audio.pause()
    engine.setQueue([a], 0)
    engine.play()
    await settle()
    assert.deepEqual(requests.map((request) => request.media_file_id), ['a', 'b', 'a'])
    assert.ok(requests.every((request) => !request.previous_attempt_id))
    rejectRenewal = true
    audio.error = { code: 2 }
    audio.dispatchEvent(new Event('error'))
    await settle()
    assert.equal(requests.at(-1).previous_attempt_id, 'attempt-3')
    assert.deepEqual(states.at(-1)?.error, { kind: 'expired', reason: 'ended' })
    assert.equal(states.at(-1)?.isPlaying, false)
    rejectRenewal = false
    engine.play()
    await settle()
    assert.equal(requests.length, 5)
    assert.equal(requests.at(-1).previous_attempt_id, undefined)
    assert.equal(states.at(-1)?.isPlaying, true)
  } finally {
    engine.release()
    create.mock.restore()
    post.mock.restore()
    put.mock.restore()
  }
})

test('a replacement stream waits for the outgoing stopped report even at the start of the file', async () => {
  const audio = new TestAudio()
  const create = mock.method(HtmlAudioEngine.prototype as any, 'createElement', () => audio)
  const opened: string[] = []
  const post = mock.method(api, 'post', async (_path: string, body: any) => {
    opened.push(body.media_file_id)
    return { data: { url: '/audio/' + body.media_file_id, attempt_id: body.media_file_id } }
  })
  let finishStop: (() => void) | undefined
  const put = mock.method(api, 'put', async (_path: string, body: any) => {
    if (body.stopped) {
      assert.equal(body.current_time_seconds, 0)
      await new Promise<void>((resolve) => { finishStop = resolve })
    }
    return { data: {} }
  })
  const engine = new HtmlAudioEngine()
  const track = (id: string) => ({ mediaFileId: id, trackTitle: id, albumId: id, albumTitle: id, durationSeconds: 600 })
  const settle = () => new Promise<void>((resolve) => setImmediate(resolve))
  try {
    engine.setQueue([track('a')], 0)
    engine.play()
    await settle()
    audio.currentTime = 0
    audio.pause()
    engine.setQueue([track('b')], 0)
    engine.play()
    await settle()
    assert.deepEqual(opened, ['a'])
    assert.equal(typeof finishStop, 'function')
    finishStop!()
    await settle()
    assert.deepEqual(opened, ['a', 'b'])
  } finally {
    finishStop?.()
    engine.release()
    create.mock.restore()
    post.mock.restore()
    put.mock.restore()
  }
})

test('switching before metadata preserves the requested audiobook resume position', async () => {
  const audio = new TestAudio()
  audio.currentTime = 0
  audio.duration = Number.NaN
  const create = mock.method(HtmlAudioEngine.prototype as any, 'createElement', () => audio)
  const post = mock.method(api, 'post', async (_path: string, body: any) => ({
    data: { url: '/audio/' + body.media_file_id, attempt_id: body.media_file_id },
  }))
  const stopped: any[] = []
  const put = mock.method(api, 'put', async (_path: string, body: any) => {
    if (body.stopped) stopped.push(body)
    return { data: {} }
  })
  const engine = new HtmlAudioEngine()
  const track = (id: string) => ({ mediaFileId: id, trackTitle: id, albumId: id, albumTitle: id, durationSeconds: 3600 })
  try {
    engine.setQueue([track('a')], 0, 600)
    await new Promise<void>((resolve) => setImmediate(resolve))
    engine.setQueue([track('b')], 0, 900)
    await new Promise<void>((resolve) => setImmediate(resolve))
    assert.equal(stopped[0]?.media_file_id, 'a')
    assert.equal(stopped[0]?.attempt_id, 'a')
    assert.equal(stopped[0]?.current_time_seconds, 600)
  } finally {
    engine.release()
    create.mock.restore()
    post.mock.restore()
    put.mock.restore()
  }
})

test('an outgoing mint finishes and retires its captured resume before the incoming mint starts', async () => {
  const audio = new TestAudio()
  const create = mock.method(HtmlAudioEngine.prototype as any, 'createElement', () => audio)
  const opened: string[] = []
  let finishMint!: (value: unknown) => void
  const post = mock.method(api, 'post', async (_path: string, body: any) => {
    opened.push(body.media_file_id)
    if (body.media_file_id === 'a') return new Promise((resolve) => { finishMint = resolve })
    return { data: { url: '/audio/b', attempt_id: 'b' } }
  })
  let finishStop: (() => void) | undefined
  const stopped: any[] = []
  const put = mock.method(api, 'put', async (_path: string, body: any) => {
    if (body.stopped) {
      stopped.push(body)
      await new Promise<void>((resolve) => { finishStop = resolve })
    }
    return { data: {} }
  })
  const engine = new HtmlAudioEngine()
  const track = (id: string) => ({ mediaFileId: id, trackTitle: id, albumId: id, albumTitle: id, durationSeconds: 3600 })
  const settle = () => new Promise<void>((resolve) => setImmediate(resolve))
  try {
    engine.setQueue([track('a')], 0, 600)
    await settle()
    engine.setQueue([track('b')], 0, 900)
    await settle()
    assert.deepEqual(opened, ['a'])
    finishMint({ data: { url: '/audio/a', attempt_id: 'pending-a' } })
    await settle()
    assert.equal(stopped[0]?.attempt_id, 'pending-a')
    assert.equal(stopped[0]?.current_time_seconds, 600)
    assert.deepEqual(opened, ['a'])
    finishStop!()
    await settle()
    assert.deepEqual(opened, ['a', 'b'])
  } finally {
    finishStop?.()
    engine.release()
    create.mock.restore()
    post.mock.restore()
    put.mock.restore()
  }
})
