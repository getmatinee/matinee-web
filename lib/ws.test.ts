// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Tests for the admin socket and the server level probe

import assert from 'node:assert/strict'
import test from 'node:test'
import { setImmediate } from 'node:timers/promises'

import axios from 'axios'

import { createReconnectingSocket, reconnectSocketsNow, withJitter } from '@/lib/ws'
import { probeServerApiLevel, setServerApiLevel } from '@/lib/serverLevel'

// The session already names its device, so the stored installation id never reaches the handshake
test('a socket offers only matinee and the token, never in the address', () => {
  const globals = globalThis as Record<string, unknown>
  const opened: Array<{ url: string; protocols?: string[] }> = []
  const previousSocket = globals.WebSocket
  globals.WebSocket = class {
    constructor(url: string, protocols?: string[]) {
      opened.push({ url, protocols })
    }
    close() {}
  }
  const exp = Math.floor(Date.now() / 1000) + 3600
  const jwt = `h.${Buffer.from(JSON.stringify({ exp })).toString('base64url')}.s`
  const store = new Map([['token', jwt], ['matinee_device_id', 'b1946ac9-2b7d-4f6e-9c3a-1f0e2d3c4b5a']])
  globals.localStorage = { getItem: (key: string) => store.get(key) ?? null, setItem: (key: string, value: string) => store.set(key, value) }
  globals.window = {
    localStorage: globals.localStorage,
    location: { protocol: 'https:', hostname: 'host', port: '', origin: 'https://host' },
  }
  try {
    const socket = createReconnectingSocket({ path: '/ws/jobs', onMessage: () => {} })
    assert.deepEqual(opened, [{ url: 'wss://host/api/ws/jobs', protocols: ['matinee', `token.${jwt}`] }])
    socket.close()
  } finally {
    globals.WebSocket = previousSocket
    delete globals.window
    delete globals.localStorage
  }
})

function stubVersionProbe(answers: Array<number | null>): { calls: number } {
  const state = { calls: 0 }
  axios.get = ((() => {
    const answer = answers[state.calls] ?? null
    state.calls++
    return answer == null ? Promise.reject(new Error('offline')) : Promise.resolve({ data: { api_version: answer } })
  }) as unknown) as typeof axios.get
  return state
}

test('a failed level probe is retried once', async () => {
  setServerApiLevel(null)
  const probe = stubVersionProbe([null, 3])
  assert.equal(await probeServerApiLevel(), 3)
  assert.equal(probe.calls, 2)
})

test('a level probe that keeps failing leaves the level unknown', async () => {
  setServerApiLevel(null)
  const probe = stubVersionProbe([null, null, 3])
  assert.equal(await probeServerApiLevel(), null)
  assert.equal(probe.calls, 2)
})

test('concurrent callers share one probe', async () => {
  setServerApiLevel(null)
  const probe = stubVersionProbe([3, 3])
  const [first, second] = await Promise.all([probeServerApiLevel(), probeServerApiLevel()])
  assert.equal(first, 3)
  assert.equal(second, 3)
  assert.equal(probe.calls, 1)
})

test('a socket retries temporary refresh failures without signing out', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const globals = globalThis as Record<string, unknown>
  const store = new Map([['token', 'expired'], ['refresh_token', 'refresh']])
  globals.localStorage = {
    getItem: (key: string) => store.get(key) ?? null,
    removeItem: (key: string) => store.delete(key),
  }
  globals.window = { location: { pathname: '/settings', origin: 'https://host', port: '' } }
  let calls = 0
  const originalPost = axios.post
  axios.post = (() => {
    calls++
    return Promise.reject({ response: { status: 503 } })
  }) as typeof axios.post
  const socket = createReconnectingSocket({ path: '/ws/jobs', onMessage: () => {}, initialDelayMs: 1 })
  try {
    await setImmediate()
    assert.equal(calls, 1)
    t.mock.timers.tick(10)
    await setImmediate()
    assert.equal(calls, 2)
    assert.equal(store.get('token'), 'expired')
    assert.equal(store.get('refresh_token'), 'refresh')
  } finally {
    socket.close()
    axios.post = originalPost
    delete globals.window
    delete globals.localStorage
  }
})

test('zero randomness keeps the base delay', () => {
  assert.equal(withJitter(5000, () => 0), 5000)
})

test('full randomness adds at most thirty percent', () => {
  assert.equal(withJitter(5000, () => 1), 6500)
})

test('a random source outside the unit range is clamped', () => {
  assert.equal(withJitter(1000, () => 4), 1300)
  assert.equal(withJitter(1000, () => -1), 1000)
})

test('the delay never shrinks below the base', () => {
  for (let i = 0; i < 200; i++) {
    const delay = withJitter(2000)
    assert.ok(delay >= 2000 && delay <= 2600, `delay ${delay} outside the band`)
  }
})

test('a socket waiting out its backoff connects at once when the network returns', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const globals = globalThis as Record<string, unknown>
  const previousSocket = globals.WebSocket
  let opened = 0
  globals.WebSocket = class {
    onclose: (() => void) | null = null
    constructor() {
      opened++
      queueMicrotask(() => this.onclose?.())
    }
    close() {}
  }
  const exp = Math.floor(Date.now() / 1000) + 3600
  const jwt = `h.${Buffer.from(JSON.stringify({ exp })).toString('base64url')}.s`
  const store = new Map([['token', jwt]])
  globals.localStorage = { getItem: (key: string) => store.get(key) ?? null }
  globals.window = {
    localStorage: globals.localStorage,
    location: { protocol: 'https:', hostname: 'host', port: '', origin: 'https://host' },
  }
  const socket = createReconnectingSocket({ path: '/ws/jobs', onMessage: () => {}, initialDelayMs: 60000 })
  try {
    await setImmediate()
    assert.equal(opened, 1)
    reconnectSocketsNow()
    assert.equal(opened, 2)
    socket.close()
    await setImmediate()
    reconnectSocketsNow()
    assert.equal(opened, 2)
  } finally {
    socket.close()
    globals.WebSocket = previousSocket
    delete globals.window
    delete globals.localStorage
  }
})
