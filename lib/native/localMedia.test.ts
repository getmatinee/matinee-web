// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Tests for the LocalMedia plugin and its fallback

import assert from 'node:assert/strict'
import test, { before } from 'node:test'
import { registerHooks } from 'node:module'

const calls: string[] = []
const fake = {
  available: true,
  urlFor: async ({ path }: { path: string }): Promise<{ url: string }> => {
    calls.push(path)
    return { url: `http://127.0.0.1:4000/token/${path}` }
  },
}
Object.assign(globalThis, {
  localMediaTest: fake,
  window: { Capacitor: { isNativePlatform: () => true } },
})
const hooks = registerHooks({ resolve(specifier, context, next) {
  if (specifier.startsWith('@capacitor/')) {
    return {
      url: 'data:text/javascript,export const App={};export const Network={};export const Filesystem={};export const Directory={Data:"DATA"};export const registerPlugin=()=>({urlFor:(o)=>globalThis.localMediaTest.urlFor(o),writeDocument:async()=>{}});export const Capacitor={isPluginAvailable:()=>globalThis.localMediaTest.available}',
      shortCircuit: true,
    }
  }
  return next(specifier, context)
} })
let localMediaUrl: typeof import('@/lib/native/localMedia')['localMediaUrl']
let localMediaPathAllowed: typeof import('@/lib/native/localMedia')['localMediaPathAllowed']
before(async () => {
  ({ localMediaUrl, localMediaPathAllowed } = await import('@/lib/native/localMedia'))
  hooks.deregister()
})

test('only relative paths inside the offline folder are served', () => {
  assert.equal(localMediaPathAllowed('matinee/media/storage-file.mp4'), true)
  assert.equal(localMediaPathAllowed('matinee/media/storage-file.2.vtt'), true)
  assert.equal(localMediaPathAllowed('/data/matinee/media/file.mp4'), false)
  assert.equal(localMediaPathAllowed('matinee/../shared_prefs/auth.xml'), false)
  assert.equal(localMediaPathAllowed('matinee/media/./file.mp4'), false)
  assert.equal(localMediaPathAllowed('other/media/file.mp4'), false)
  assert.equal(localMediaPathAllowed('matinee'), false)
  assert.equal(localMediaPathAllowed('matinee//file.mp4'), false)
  assert.equal(localMediaPathAllowed('matinee\\media\\file.mp4'), false)
  assert.equal(localMediaPathAllowed(''), false)
})

test('the plugin answers with its own URL for a downloaded file', async () => {
  calls.length = 0
  assert.equal(await localMediaUrl('matinee/media/storage-file.mp4'), 'http://127.0.0.1:4000/token/matinee/media/storage-file.mp4')
  assert.deepEqual(calls, ['matinee/media/storage-file.mp4'])
})

test('a refused path never reaches the plugin', async () => {
  calls.length = 0
  assert.equal(await localMediaUrl('../outside.mp4'), null)
  assert.deepEqual(calls, [])
})

test('a missing plugin, a rejection or an empty answer all fall back', async () => {
  fake.available = false
  assert.equal(await localMediaUrl('matinee/media/file.mp4'), null)
  fake.available = true
  const original = fake.urlFor
  fake.urlFor = async () => { throw Object.assign(new Error('refused'), { code: 'INVALID_PATH' }) }
  assert.equal(await localMediaUrl('matinee/media/file.mp4'), null)
  fake.urlFor = async () => ({ url: '' })
  assert.equal(await localMediaUrl('matinee/media/file.mp4'), null)
  fake.urlFor = original
})
