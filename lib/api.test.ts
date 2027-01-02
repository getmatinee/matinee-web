// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Tests for which requests share one call

import assert from 'node:assert/strict'
import test, { mock } from 'node:test'
import axios from 'axios'

import {
  adoptAssetToken,
  api,
  clearAssetToken,
  ensureAssetToken,
  fetchAllPages,
  generateUUID,
  invalidateApiCache,
  mutationPurgePrefixes,
  onAssetTokenChange,
  resolveAssetUrl,
  refreshSession,
  revokeSession,
  getSessionScope,
  tokenLooksExpired,
} from '@/lib/api'

const requestWithInterceptors = api.request.bind(api)

// Replacing api.request turns the client into a call counter, since the wrappers call nothing else on the axios instance
function stubRequests(): string[] {
  const calls: string[] = []
  api.request = ((config: { method?: string; url?: string }) => {
    calls.push(`${config.method} ${config.url}`)
    return Promise.resolve({ data: {}, status: 200, statusText: 'OK', headers: {}, config })
  }) as typeof api.request
  return calls
}

function installBrowserGlobals(sessionToken: string | null): () => void {
  const store = new Map<string, string>()
  if (sessionToken) store.set('token', sessionToken)
  const globals = globalThis as Record<string, unknown>
  globals.localStorage = {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => void store.set(key, String(value)),
    removeItem: (key: string) => void store.delete(key),
  }
  globals.window = {
    localStorage: globals.localStorage,
    location: { protocol: 'https:', hostname: 'host', port: '', origin: 'https://host' },
    dispatchEvent: () => true,
  }
  return () => {
    delete globals.window
    delete globals.localStorage
  }
}

test('identical GETs in flight share one request', async () => {
  const calls = stubRequests()
  await Promise.all([api.get('/settings/server'), api.get('/settings/server')])
  assert.deepEqual(calls, ['GET /settings/server'])
})

test('a GET marked noCache is never shared', async () => {
  const calls = stubRequests()
  await Promise.all([
    api.get('/settings/transcoding', { noCache: true }),
    api.get('/settings/transcoding', { noCache: true }),
  ])
  assert.equal(calls.length, 2)
})

test('aborting one GET leaves an independently cancellable caller running', async () => {
  const originalRequest = api.request
  const originalAdapter = api.defaults.adapter
  const requests: Array<{ config: any; resolve: (value: any) => void }> = []
  const first = new AbortController()
  const second = new AbortController()
  api.request = requestWithInterceptors
  api.defaults.adapter = (config) => new Promise((resolve, reject) => {
    requests.push({ config, resolve })
    config.signal?.addEventListener?.('abort', () => reject(new axios.CanceledError('cancelled')))
  })
  try {
    const results = Promise.allSettled([
      api.get('/independent-cancel', { signal: first.signal }),
      api.get('/independent-cancel', { signal: second.signal }),
    ])
    await new Promise<void>((resolve) => setImmediate(resolve))
    first.abort()
    for (const { config, resolve } of requests) {
      if (!config.signal?.aborted) resolve({ data: { ok: true }, status: 200, statusText: 'OK', headers: {}, config })
    }
    const [cancelled, completed] = await results
    assert.equal(cancelled.status, 'rejected')
    assert.equal(completed.status, 'fulfilled')
    assert.equal(second.signal.aborted, false)
    assert.equal(requests.length, 2)
  } finally {
    api.request = originalRequest
    api.defaults.adapter = originalAdapter
  }
})

test('an already aborted GET cannot read a cached answer', async () => {
  stubRequests()
  await api.get('/libraries/cancelled')
  const controller = new AbortController()
  controller.abort()
  await assert.rejects(api.get('/libraries/cancelled', { signal: controller.signal }), { code: 'ERR_CANCELED' })
})

// Two players opening a session for the same file must each get their own
test('identical POSTs each reach the server', async () => {
  const calls = stubRequests()
  const body = { media_file_id: 'file-1', quality: 'original' }
  await Promise.all([api.post('/stream/sessions', body), api.post('/stream/sessions', body)])
  assert.deepEqual(calls, ['POST /stream/sessions', 'POST /stream/sessions'])
})

test('identical DELETEs each reach the server', async () => {
  const calls = stubRequests()
  await Promise.all([api.delete('/stream/sessions/s1'), api.delete('/stream/sessions/s1')])
  assert.equal(calls.length, 2)
})

test('image URLs carry the asset token once one is held and never after it expired', () => {
  clearAssetToken()
  adoptAssetToken('asset-1', Date.now() + 6 * 60 * 60 * 1000)
  assert.match(resolveAssetUrl('/assets?path=a.jpg') ?? '', /token=asset-1/)
  adoptAssetToken('asset-2', Date.now() - 1000)
  assert.doesNotMatch(resolveAssetUrl('/assets?path=a.jpg') ?? '', /token=asset-2/)
  clearAssetToken()
})

// useAssetSrc pins the token an image was first drawn with, so a passed token has to beat the held asset token
test('an explicit asset token beats the held one', () => {
  const restore = installBrowserGlobals('session-jwt')
  try {
    clearAssetToken()
    adoptAssetToken('asset-held', Date.now() + 6 * 60 * 60 * 1000)
    assert.match(resolveAssetUrl('/assets?path=a.jpg', 'pinned') ?? '', /token=pinned/)
  } finally {
    clearAssetToken()
    restore()
  }
})

// The server opens artwork for an asset token only, and a session token in a URL would outlive its sign-out in logs and caches
test('an image URL never carries the session token', async () => {
  const restore = installBrowserGlobals('session-jwt')
  try {
    stubRequests()
    clearAssetToken()
    assert.equal(resolveAssetUrl('/assets?path=a.jpg'), undefined)
    adoptAssetToken('asset-held', Date.now() + 6 * 60 * 60 * 1000)
    assert.match(resolveAssetUrl('/assets?path=a.jpg') ?? '', /token=asset-held/)
    adoptAssetToken('asset-stale', Date.now() - 1000)
    assert.equal(resolveAssetUrl('/assets?path=a.jpg'), undefined)
  } finally {
    await ensureAssetToken()
    clearAssetToken()
    restore()
  }
})

test('images drawn without a token hear when one arrives', () => {
  clearAssetToken()
  let heard = 0
  const stop = onAssetTokenChange(() => heard++)
  adoptAssetToken('asset-new', Date.now() + 6 * 60 * 60 * 1000)
  stop()
  adoptAssetToken('asset-later', Date.now() + 6 * 60 * 60 * 1000)
  assert.equal(heard, 1)
  clearAssetToken()
})

// Not found is a failure like any other, so the client keeps asking after the pause instead of giving up for the session
test('a failed asset token request is retried after a pause and not on every image', async () => {
  const restore = installBrowserGlobals('session-jwt')
  const realNow = Date.now
  let now = realNow()
  Date.now = () => now
  try {
    clearAssetToken()
    let calls = 0
    api.request = (() => {
      calls++
      return Promise.reject(Object.assign(new Error('not found'), { response: { status: 404 } }))
    }) as typeof api.request
    await ensureAssetToken()
    await ensureAssetToken()
    assert.equal(calls, 1)
    now += 16000
    await ensureAssetToken()
    assert.equal(calls, 2)
  } finally {
    Date.now = realNow
    clearAssetToken()
    restore()
  }
})

test('images waiting for a token get one after a failed request without drawing anything new', async () => {
  const restore = installBrowserGlobals('session-jwt')
  mock.timers.enable({ apis: ['setTimeout', 'Date'], now: Date.now() })
  const stop = onAssetTokenChange(() => {})
  try {
    clearAssetToken()
    let calls = 0
    api.request = (() => {
      calls++
      if (calls === 1) return Promise.reject(Object.assign(new Error('offline'), { code: 'ERR_NETWORK' }))
      return Promise.resolve({ data: { token: 'asset-after-retry', expires_at: new Date(Date.now() + 12 * 60 * 60 * 1000).toISOString() } })
    }) as typeof api.request
    await ensureAssetToken()
    assert.equal(calls, 1)
    mock.timers.tick(15000)
    for (let i = 0; i < 5; i++) await new Promise((resolve) => setImmediate(resolve))
    assert.equal(calls, 2)
    assert.match(localStorage.getItem('asset_token') ?? '', /asset-after-retry/)
  } finally {
    stop()
    clearAssetToken()
    mock.timers.reset()
    api.request = requestWithInterceptors
    restore()
  }
})

test('a session refresh during an asset token request still ends with a token for the refreshed session', async () => {
  const restore = installBrowserGlobals('expired-jwt')
  const originalPost = axios.post
  try {
    clearAssetToken()
    localStorage.setItem('refresh_token', 'refresh-token')
    const sessions: string[] = []
    let finishFirst!: (response: any) => void
    api.request = (() => {
      sessions.push(localStorage.getItem('token') ?? '')
      if (sessions.length === 1) return new Promise((resolve) => { finishFirst = resolve })
      return Promise.resolve({ data: { token: 'asset-fresh', expires_at: new Date(Date.now() + 12 * 60 * 60 * 1000).toISOString() } })
    }) as typeof api.request
    const first = ensureAssetToken()
    axios.post = (() => Promise.resolve({ data: { token: 'fresh-jwt', refresh_token: 'next' } })) as typeof axios.post
    assert.equal(await refreshSession(), true)
    finishFirst({ data: { token: 'asset-old', expires_at: new Date(Date.now() + 12 * 60 * 60 * 1000).toISOString() } })
    await first
    for (let i = 0; i < 5; i++) await new Promise((resolve) => setImmediate(resolve))
    assert.deepEqual(sessions, ['expired-jwt', 'fresh-jwt'])
    assert.match(localStorage.getItem('asset_token') ?? '', /asset-fresh/)
  } finally {
    axios.post = originalPost
    api.request = requestWithInterceptors
    clearAssetToken()
    restore()
  }
})

// Reminting on every session refresh would change every image URL mounted after it
test('an asset token with hours left is not reminted', async () => {
  const restore = installBrowserGlobals('session-jwt')
  try {
    const calls = stubRequests()
    clearAssetToken()
    adoptAssetToken('asset-held', Date.now() + 11 * 60 * 60 * 1000)
    await ensureAssetToken()
    assert.deepEqual(calls, [])
    await ensureAssetToken(true)
    assert.deepEqual(calls, ['GET /me/asset-token'])
  } finally {
    clearAssetToken()
    restore()
  }
})

test('an asset token inside the renew window is fetched again', async () => {
  const restore = installBrowserGlobals('session-jwt')
  try {
    const calls = stubRequests()
    clearAssetToken()
    adoptAssetToken('asset-held', Date.now() + 30 * 60 * 1000)
    await ensureAssetToken()
    assert.deepEqual(calls, ['GET /me/asset-token'])
  } finally {
    clearAssetToken()
    restore()
  }
})

test('a music mutation also purges the library and playback listings', () => {
  assert.deepEqual(mutationPurgePrefixes('/music/favorites/abc'), ['/music', '/libraries', '/playback'])
  assert.deepEqual(mutationPurgePrefixes('/lists/1/items'), ['/lists', '/playback/recent', '/music/recent'])
  assert.deepEqual(mutationPurgePrefixes('/settings/server'), ['/settings'])
  assert.deepEqual(mutationPurgePrefixes(''), [])
})

test('the cached library list is refetched after a music mutation', async () => {
  invalidateApiCache('')
  const calls = stubRequests()
  await api.get('/libraries')
  await api.get('/libraries')
  await api.delete('/music/favorites/abc')
  await api.get('/libraries')
  assert.deepEqual(calls, ['GET /libraries', 'DELETE /music/favorites/abc', 'GET /libraries'])
})

test('an edit in the admin area is seen by the library rows, the genre filter, Continue Watching and the page of the title', async () => {
  invalidateApiCache('')
  const calls = stubRequests()
  const listings = ['/libraries/7/recent', '/genres', '/playback/recent', '/media/42', '/tv/42']
  for (const url of listings) await api.get(url)
  await api.put('/admin/media/42/metadata', {})
  for (const url of listings) await api.get(url)
  assert.deepEqual(calls.slice(listings.length + 1), listings.map((url) => `GET ${url}`))
})

test('a cache hit carries the headers the server sent', async () => {
  invalidateApiCache('')
  api.request = ((config: { method?: string; url?: string }) =>
    Promise.resolve({ data: [], status: 200, statusText: 'OK', headers: { 'x-served': 'origin' }, config })) as typeof api.request
  await api.get('/libraries')
  const hit = await api.get('/libraries')
  assert.equal(hit.headers['x-served'], 'origin')
})

test('the cache still hands out private copies where the browser has no structuredClone', async () => {
  invalidateApiCache('')
  const globals = globalThis as { structuredClone?: typeof structuredClone }
  const original = globals.structuredClone
  delete globals.structuredClone
  try {
    api.request = ((config: { method?: string; url?: string }) =>
      Promise.resolve({ data: [{ id: 'a' }], status: 200, statusText: 'OK', headers: {}, config })) as typeof api.request
    const first = await api.get('/libraries')
    first.data[0].id = 'changed'
    const hit = await api.get('/libraries')
    assert.deepEqual(hit.data, [{ id: 'a' }])
  } finally {
    globals.structuredClone = original
    invalidateApiCache('')
  }
})

test('an invalidated in-flight response cannot refill the cache', async () => {
  invalidateApiCache('')
  let finish!: (value: any) => void
  api.request = (() => new Promise((resolve) => { finish = resolve })) as typeof api.request
  const oldRequest = api.get('/libraries')
  invalidateApiCache('')
  finish({ data: ['old'], status: 200, headers: {} })
  await oldRequest
  const calls = stubRequests()
  await api.get('/libraries')
  assert.deepEqual(calls, ['GET /libraries'])
})

test('cached account data belongs to the requesting session', async () => {
  invalidateApiCache('')
  const restore = installBrowserGlobals('first-user')
  try {
    const calls = stubRequests()
    await api.get('/me/account')
    localStorage.setItem('token', 'second-user')
    await api.get('/me/account')
    assert.deepEqual(calls, ['GET /me/account', 'GET /me/account'])
  } finally {
    invalidateApiCache('')
    restore()
  }
})

test('temporary refresh failures preserve the session credentials', async () => {
  const restore = installBrowserGlobals('expired-token')
  const originalPost = axios.post
  try {
    localStorage.setItem('refresh_token', 'refresh-token')
    for (const status of [undefined, 429, 503]) {
      const failure = { response: status ? { status } : undefined }
      axios.post = (() => Promise.reject(failure)) as typeof axios.post
      await assert.rejects(refreshSession(), (err) => err === failure)
      assert.equal(localStorage.getItem('refresh_token'), 'refresh-token')
    }
    axios.post = (() => Promise.reject({ response: { status: 401 } })) as typeof axios.post
    assert.equal(await refreshSession(), false)
    assert.equal(localStorage.getItem('refresh_token'), null)
  } finally {
    axios.post = originalPost
    restore()
  }
})

test('a successful refresh hands the signed-in user to listeners along with the token', async () => {
  const restore = installBrowserGlobals('expired-token')
  const originalPost = axios.post
  stubRequests()
  const events: unknown[] = []
  ;(globalThis as { window: { dispatchEvent: (event: Event) => boolean } }).window.dispatchEvent = (event) => {
    events.push((event as CustomEvent).detail)
    return true
  }
  try {
    localStorage.setItem('refresh_token', 'refresh-token')
    const user = { id: 'u1', username: 'renamed' }
    axios.post = (() => Promise.resolve({ data: { token: 'fresh', refresh_token: 'next', user } })) as typeof axios.post
    assert.equal(await refreshSession(), true)
    assert.deepEqual(events.at(-1), { token: 'fresh', user })
    assert.equal(localStorage.getItem('user'), JSON.stringify(user))
  } finally {
    axios.post = originalPost
    api.request = requestWithInterceptors
    invalidateApiCache('')
    restore()
  }
})

function stubPages(pages: number[], total?: string): string[] {
  invalidateApiCache('')
  const calls: string[] = []
  api.request = ((config: { method?: string; url?: string; params?: { page?: number } }) => {
    const page = config.params?.page ?? 1
    calls.push(`${config.url}?page=${page}`)
    const rows = Array.from({ length: pages[page - 1] ?? 0 }, (_, i) => ({ id: `${page}-${i}` }))
    const headers = total == null ? {} : { 'x-total-count': total }
    return Promise.resolve({ data: rows, status: 200, statusText: 'OK', headers, config })
  }) as typeof api.request
  return calls
}

test('a full last page ends the walk when the total says so', async () => {
  const calls = stubPages([500, 500], '1000')
  const rows = await fetchAllPages('/music/tracks')
  assert.equal(rows.length, 1000)
  assert.deepEqual(calls, ['/music/tracks?page=1', '/music/tracks?page=2'])
})

test('a short page still ends the walk without a usable total', async () => {
  for (const total of [undefined, 'many', '']) {
    const calls = stubPages([500, 3], total)
    const rows = await fetchAllPages('/music/tracks')
    assert.equal(rows.length, 503)
    assert.deepEqual(calls, ['/music/tracks?page=1', '/music/tracks?page=2'])
  }
})

test('a corrupt session token counts as expired while a device token never does', () => {
  const now = 1_700_000_000_000
  const payload = (exp: number) => Buffer.from(JSON.stringify({ exp })).toString('base64url')
  assert.equal(tokenLooksExpired('garbage', now), true)
  assert.equal(tokenLooksExpired('mtk_opaque', now), false)
  assert.equal(tokenLooksExpired(`h.${payload(now / 1000 + 60)}.s`, now), false)
  assert.equal(tokenLooksExpired(`h.${payload(now / 1000 - 60)}.s`, now), true)
  assert.equal(tokenLooksExpired(null, now), true)
})

test('late refresh success or rejection cannot overwrite another tab session', async () => {
  const restore = installBrowserGlobals('expired-token')
  const originalPost = axios.post
  try {
    for (const rejected of [false, true]) {
      localStorage.setItem('refresh_token', 'old-refresh')
      let finish!: (response: any) => void
      let fail!: (error: any) => void
      axios.post = (() => new Promise((resolve, reject) => { finish = resolve; fail = reject })) as typeof axios.post
      const pending = refreshSession()
      localStorage.setItem('token', 'mtk_current')
      localStorage.setItem('refresh_token', 'current-refresh')
      localStorage.setItem('user', 'current-user')
      if (rejected) fail({ response: { status: 401 } })
      else finish({ data: { token: 'stale-token', refresh_token: 'stale-refresh', user: 'stale-user' } })
      assert.equal(await pending, true)
      assert.equal(localStorage.getItem('token'), 'mtk_current')
      assert.equal(localStorage.getItem('refresh_token'), 'current-refresh')
      assert.equal(localStorage.getItem('user'), 'current-user')
    }
  } finally {
    axios.post = originalPost
    restore()
  }
})

test('refresh finishing after logout cannot restore the session', async () => {
  const restore = installBrowserGlobals('expired-token')
  const originalPost = axios.post
  try {
    localStorage.setItem('refresh_token', 'old-refresh')
    let finish!: (response: any) => void
    axios.post = (() => new Promise((resolve) => { finish = resolve })) as typeof axios.post
    const pending = refreshSession()
    localStorage.removeItem('token')
    localStorage.removeItem('refresh_token')
    finish({ data: { token: 'stale-token', refresh_token: 'stale-refresh' } })
    await assert.rejects(pending, /Session changed/)
    assert.equal(localStorage.getItem('token'), null)
    assert.equal(localStorage.getItem('refresh_token'), null)
  } finally {
    axios.post = originalPost
    restore()
  }
})

test('an asset token response from a previous session cannot repopulate storage', async () => {
  const restore = installBrowserGlobals('first-session')
  try {
    clearAssetToken()
    let finish!: (response: any) => void
    api.request = (() => new Promise((resolve) => { finish = resolve })) as typeof api.request
    const pending = ensureAssetToken(true)
    localStorage.setItem('token', 'other-session')
    clearAssetToken()
    finish({ data: { token: 'old-asset', expires_at: new Date(Date.now() + 3600000).toISOString() } })
    await pending
    assert.equal(localStorage.getItem('asset_token'), null)
  } finally {
    clearAssetToken()
    restore()
  }
})

test('queued requests reject a changed owner and retain captured credentials', async () => {
  const restore = installBrowserGlobals('first-token')
  try {
    localStorage.setItem('user', JSON.stringify({ id: 'first-user' }))
    const expectedSession = { scope: getSessionScope()!, token: 'first-token', baseURL: 'https://host/api' }
    let requests = 0
    const adapter = async (config: any) => {
      requests++
      assert.equal(config.baseURL, expectedSession.baseURL)
      assert.equal(config.headers.Authorization, 'Bearer first-token')
      return { data: {}, status: 200, statusText: 'OK', headers: {}, config }
    }
    localStorage.setItem('user', JSON.stringify({ id: 'second-user' }))
    localStorage.setItem('token', 'second-token')
    await assert.rejects(requestWithInterceptors({ url: '/playback/state/batch', method: 'POST', expectedSession, adapter }), { code: 'ERR_SESSION_CHANGED' })
    assert.equal(requests, 0)
    localStorage.setItem('user', JSON.stringify({ id: 'first-user' }))
    await requestWithInterceptors({ url: '/playback/state/batch', method: 'POST', expectedSession, adapter })
    assert.equal(requests, 1)
  } finally { restore() }
})

test('a scoped live report retries with refreshed credentials only for the same owner', async () => {
  const restore = installBrowserGlobals('expired-token')
  const originalPost = axios.post
  const originalRequest = api.request
  api.request = requestWithInterceptors
  try {
    for (const changedOwner of [false, true]) {
      localStorage.setItem('user', JSON.stringify({ id: 'first-user' }))
      localStorage.setItem('token', 'expired-token')
      localStorage.setItem('refresh_token', 'old-refresh')
      const expectedSession = { scope: getSessionScope()!, token: 'expired-token', baseURL: 'https://host/api' }
      let requests = 0
      axios.post = (async () => {
        if (changedOwner) {
          localStorage.setItem('user', JSON.stringify({ id: 'second-user' }))
          localStorage.setItem('token', 'mtk_second')
          localStorage.setItem('refresh_token', 'second-refresh')
        }
        return { data: { token: 'mtk_refreshed', refresh_token: 'new-refresh', user: { id: 'first-user' } } }
      }) as typeof axios.post
      const pending = requestWithInterceptors({
        url: '/playback/state', method: 'PUT', expectedSession,
        adapter: async (config) => {
          requests++
          if (requests === 1) throw new axios.AxiosError('expired', undefined, config, undefined, {
            data: {}, status: 401, statusText: 'Unauthorized', headers: {}, config,
          })
          assert.equal(config.headers.Authorization, 'Bearer mtk_refreshed')
          return { data: {}, status: 200, statusText: 'OK', headers: {}, config }
        },
      })
      if (changedOwner) {
        await assert.rejects(pending)
        assert.equal(requests, 1)
        assert.equal(localStorage.getItem('token'), 'mtk_second')
      } else {
        await pending
        assert.equal(requests, 2)
      }
    }
  } finally {
    api.request = originalRequest
    axios.post = originalPost
    restore()
  }
})

test('signing out captures credentials before storage is cleared', async () => {
  const restore = installBrowserGlobals('mtk_device')
  const originalAdapter = axios.defaults.adapter
  try {
    localStorage.setItem('refresh_token', 'refresh-token')
    const sent: unknown[] = []
    axios.defaults.adapter = async (config) => {
      sent.push([config.url, JSON.parse(config.data), config.headers.Authorization])
      return { data: {}, status: 200, statusText: 'OK', headers: {}, config }
    }
    revokeSession()
    localStorage.removeItem('token')
    localStorage.removeItem('refresh_token')
    await new Promise((resolve) => setImmediate(resolve))
    assert.deepEqual(sent, [['https://host/api/auth/logout', {
      refresh_token: 'refresh-token', device_token: 'mtk_device',
    }, 'Bearer mtk_device']])
  } finally {
    axios.defaults.adapter = originalAdapter
    restore()
  }
})

test('signing out with an expired access token revokes without rotating it', async () => {
  const restore = installBrowserGlobals('expired-jwt')
  const originalAdapter = axios.defaults.adapter
  try {
    localStorage.setItem('refresh_token', 'aged-refresh')
    const sent: unknown[] = []
    axios.defaults.adapter = async (config) => {
      sent.push([config.url, JSON.parse(config.data)])
      return { data: {}, status: 200, statusText: 'OK', headers: {}, config }
    }
    revokeSession()
    localStorage.removeItem('token')
    localStorage.removeItem('refresh_token')
    await new Promise((resolve) => setImmediate(resolve))
    assert.deepEqual(sent, [['https://host/api/auth/logout', { refresh_token: 'aged-refresh' }]])
    assert.equal(localStorage.getItem('token'), null)
  } finally {
    axios.defaults.adapter = originalAdapter
    restore()
  }
})

test('signing out revokes an access session even without a refresh token', async () => {
  const restore = installBrowserGlobals('access-only-jwt')
  const originalAdapter = axios.defaults.adapter
  try {
    const sent: unknown[] = []
    axios.defaults.adapter = async (config) => {
      sent.push([config.url, JSON.parse(config.data), config.headers.Authorization])
      return { data: {}, status: 200, statusText: 'OK', headers: {}, config }
    }
    revokeSession()
    localStorage.removeItem('token')
    await new Promise((resolve) => setImmediate(resolve))
    assert.deepEqual(sent, [['https://host/api/auth/logout', {}, 'Bearer access-only-jwt']])
  } finally {
    axios.defaults.adapter = originalAdapter
    restore()
  }
})

test('a stalled refresh gives up and leaves the next one free to start', async () => {
  const restore = installBrowserGlobals('expired-token')
  const originalPost = axios.post
  try {
    stubRequests()
    localStorage.setItem('refresh_token', 'refresh-token')
    const timeouts: Array<number | undefined> = []
    axios.post = ((_url: string, _body: unknown, config?: { timeout?: number }) => {
      timeouts.push(config?.timeout)
      return Promise.reject(new axios.AxiosError('stalled', 'ECONNABORTED'))
    }) as typeof axios.post
    await assert.rejects(refreshSession(), { code: 'ECONNABORTED' })
    assert.ok(timeouts[0] != null && timeouts[0] > 0 && timeouts[0] <= 20000, `refresh timeout ${timeouts[0]}`)
    axios.post = ((_url: string, _body: unknown, config?: { timeout?: number }) => {
      timeouts.push(config?.timeout)
      return Promise.resolve({ data: { token: 'mtk_fresh' } })
    }) as typeof axios.post
    assert.equal(await refreshSession(), true)
    assert.equal(localStorage.getItem('token'), 'mtk_fresh')
    assert.equal(timeouts.length, 2)
  } finally {
    axios.post = originalPost
    clearAssetToken()
    restore()
  }
})

test('refreshing profile fields preserves account scope while logout and account changes invalidate it', () => {
  const restore = installBrowserGlobals('first-token')
  try {
    localStorage.setItem('user', JSON.stringify({ id: 'account-a', username: 'old', is_admin: false }))
    const scope = getSessionScope()
    assert.ok(scope)
    localStorage.setItem('token', 'rotated-token')
    localStorage.setItem('user', JSON.stringify({ id: 'account-a', username: 'new', email: 'new@example.test', is_admin: true }))
    assert.equal(getSessionScope(), scope)
    localStorage.setItem('user', JSON.stringify({ id: 'account-b' }))
    assert.notEqual(getSessionScope(), scope)
    localStorage.removeItem('token')
    assert.equal(getSessionScope(), null)
  } finally { restore() }
})


test('an unauthenticated request cannot move its credentials to a newly selected server', async () => {
  const restore = installBrowserGlobals(null)
  try {
    let sent = false
    const expectedSession = { scope: null, token: 'pending-device-token', baseURL: 'https://host/api' }
    Object.assign(window.location, { origin: 'https://different.test' })
    await assert.rejects(requestWithInterceptors({
      url: '/me/devices', method: 'POST', expectedSession,
      adapter: async (config) => {
        sent = true
        return { data: {}, status: 200, statusText: 'OK', headers: {}, config }
      },
    }), { code: 'ERR_SESSION_CHANGED' })
    assert.equal(sent, false)
  } finally {
    restore()
  }
})

test('an asset url is not built without a token', () => {
  clearAssetToken()
  assert.equal(resolveAssetUrl('/api/assets?path=a.jpg'), undefined)
  assert.match(resolveAssetUrl('/api/assets?path=a.jpg', 'pinned') ?? '', /\?path=a\.jpg&token=pinned$/)
  assert.equal(resolveAssetUrl('https://cdn.example.test/a.jpg'), 'https://cdn.example.test/a.jpg')
})

test('ids are still minted on iOS 15 where crypto has no randomUUID', () => {
  Object.defineProperty(crypto, 'randomUUID', { value: undefined, configurable: true })
  try {
    assert.equal(typeof crypto.randomUUID, 'undefined')
    const first = generateUUID()
    assert.match(first, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/)
    assert.notEqual(generateUUID(), first)
  } finally {
    delete (crypto as { randomUUID?: unknown }).randomUUID
  }
  assert.equal(typeof crypto.randomUUID, 'function')
})

test('asking for the watched marks keeps the cached rows, a reported position does not', async () => {
  invalidateApiCache('')
  const calls = stubRequests()
  const listings = ['/libraries', '/libraries/7/recent', '/playback/recent']
  for (const url of listings) await api.get(url)
  await api.post('/playback/summary', { media_ids: ['42'] })
  for (const url of listings) await api.get(url)
  assert.deepEqual(calls.slice(listings.length), ['POST /playback/summary'])
  await api.put('/playback/state', {})
  for (const url of listings) await api.get(url)
  assert.deepEqual(calls.slice(listings.length + 2), listings.map((url) => `GET ${url}`))
})
