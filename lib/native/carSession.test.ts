// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Checks native credential handoff across account changes and logout

import assert from 'node:assert/strict'
import test from 'node:test'
import axios from 'axios'
import { registerHooks } from 'node:module'
import { api, getSessionScope } from '@/lib/api'

const contexts: unknown[][] = []
Object.assign(globalThis, { nativeContextTest: async (...args: unknown[]) => { contexts.push(args) } })
const hooks = registerHooks({ resolve(specifier, context, next) {
  if (specifier === '@/lib/native/mediaSession' && context.parentURL?.endsWith('/carSession.ts')) {
    return { url: 'data:text/javascript,export const setMediaSessionContext=globalThis.nativeContextTest', shortCircuit: true }
  }
  return next(specifier, context)
} })

const turn = () => new Promise<void>((resolve) => setImmediate(resolve))

test('an old handoff cannot replace another account and logout clears native credentials', async () => {
  const { ensureCarSessionContext } = await import('@/lib/native/carSession')
  hooks.deregister()
  const values = new Map<string, string>()
  const originalPost = api.post
  const originalRevocation = axios.post
  const revoked: Array<[string, any]> = []
  axios.post = (async (url, body) => { revoked.push([url, body]); return { data: {} } }) as typeof axios.post
  Object.assign(globalThis, {
    localStorage: { getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => { values.set(key, value) }, removeItem: (key: string) => { values.delete(key) } },
    window: { Capacitor: { isNativePlatform: () => true } },
  })
  const select = (user: string, server: string) => {
    values.set('user', JSON.stringify({ id: user }))
    values.set('token', `jwt_${user}`)
    values.set('serverBaseUrl', server)
  }
  try {
    select('first', 'https://first.test')
    values.set('matinee_car_token', 'mtk_unowned')
    const firstScope = getSessionScope()
    let finish!: (value: any) => void
    api.post = (async (_path, _body, config) => {
      assert.equal(config?.expectedSession?.scope, firstScope)
      return new Promise((resolve) => { finish = resolve })
    }) as typeof api.post
    const first = ensureCarSessionContext('jwt_first')
    await turn()
    select('second', 'https://second.test')
    api.post = (async (_path, _body, config) => {
      assert.equal(config?.expectedSession?.scope, getSessionScope())
      return { data: { token: 'mtk_second_car' } }
    }) as typeof api.post
    await ensureCarSessionContext('jwt_second')
    finish({ data: { token: 'mtk_stale' } })
    await first
    assert.equal(JSON.parse(values.get('matinee_car_token')!).token, 'mtk_second_car')
    assert.equal(contexts.some((args) => args[2] === 'mtk_stale'), false)
    assert.deepEqual(contexts.at(-1), ['https://second.test', 'second', 'mtk_second_car', getSessionScope()])
    values.delete('token')
    values.delete('user')
    await ensureCarSessionContext(null)
    assert.deepEqual(contexts.at(-1), ['', '', '', null])
    assert.equal(values.has('matinee_car_token'), false)
    assert.deepEqual(revoked.map(([url, body]) => [url, body.device_token]), [
      ['https://first.test/api/auth/logout', 'mtk_stale'],
      ['https://second.test/api/auth/logout', 'mtk_second_car'],
    ])
    select('second', 'https://SECOND.test:443/')
    values.set('token', 'mtk_primary')
    api.post = (async () => { assert.fail('primary device token should be reused') }) as typeof api.post
    await ensureCarSessionContext('mtk_primary')
    assert.deepEqual(contexts.at(-1), ['https://second.test', 'second', 'mtk_primary', getSessionScope()])
    assert.equal(values.has('matinee_car_token'), false)
    assert.equal(contexts.some((args) => args[3] !== null && args[2] === ''), false, 'minting a car token must not clear native credentials')
  } finally {
    api.post = originalPost
    axios.post = originalRevocation
    delete (globalThis as any).localStorage
    delete (globalThis as any).window
  }
})

test('an iOS token is not named after CarPlay, which the app does not offer', async () => {
  const { nativeTokenDevice } = await import('@/lib/native/carSession')
  assert.deepEqual(nativeTokenDevice({ platform: 'iOS', form_factor: 'phone' }), { name: 'Background audio', form_factor: 'phone' })
  assert.deepEqual(nativeTokenDevice({ platform: 'Android', form_factor: 'phone' }), { name: 'Android Auto', form_factor: 'car' })
})
