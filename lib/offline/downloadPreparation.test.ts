// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Downloads retry saturation without transferring missing renders or outliving cancellation

import assert from 'node:assert/strict'
import test, { before } from 'node:test'
import { registerHooks } from 'node:module'

// The i18n module renders JSX, which the test runner cannot load, so the messages come back as their keys
const hooks = registerHooks({ resolve(specifier, context, next) {
  if (specifier === '@/lib/i18n' && context.parentURL?.endsWith('/downloadPreparation.ts')) {
    return { url: 'data:text/javascript,export const translateStatic=(key)=>key', shortCircuit: true }
  }
  return next(specifier, context)
} })
let awaitDownloadReady: typeof import('@/lib/offline/downloadPreparation')['awaitDownloadReady']
before(async () => {
  ({ awaitDownloadReady } = await import('@/lib/offline/downloadPreparation'))
  hooks.deregister()
})

const settle = async () => { for (let i = 0; i < 12; i++) await Promise.resolve() }
const httpError = (status: number) => Object.assign(new Error(`HTTP ${status}`), { isAxiosError: true, response: { status } })
const active = async () => {}

test('saturation retries preparation and a lost render is prepared again before transfer', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] })
  let prepares = 0
  let polls = 0
  const pending = awaitDownloadReady({
    prepare: async () => {
      if (++prepares <= 3) throw httpError(503)
      return { status: 'processing' }
    },
    status: async () => ++polls === 1 ? { status: 'none' } : { status: 'ready', container: 'm4a' },
    checkActive: active, onProgress: () => {},
  })
  await settle()
  for (let i = 0; i < 6; i++) { t.mock.timers.tick(1000); await settle() }
  assert.equal(await pending, 'm4a')
  assert.equal(prepares, 5)
  assert.equal(polls, 2)
})

test('cancellation during overload prevents further work', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] })
  let cancelled = false
  let calls = 0
  const pending = awaitDownloadReady({
    prepare: async () => { calls++; throw httpError(503) },
    status: async () => { throw new Error('must not poll rejected work') },
    checkActive: async () => { if (cancelled) throw new Error('cancelled') },
    onProgress: () => {},
  })
  const rejected = assert.rejects(pending, /cancelled/)
  await settle()
  cancelled = true
  t.mock.timers.tick(1000)
  await rejected
  assert.equal(calls, 1)
})

test('continuous overload expires instead of retrying forever', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] })
  let calls = 0
  const pending = awaitDownloadReady({
    prepare: async () => { calls++; throw httpError(503) }, status: async () => ({}),
    checkActive: active, onProgress: () => {},
  })
  const rejected = assert.rejects(pending, /notifications\.downloadRenderTimeout/)
  await settle()
  t.mock.timers.tick(4 * 60 * 60_000)
  await rejected
  assert.equal(calls, 1)
})

test('permanent rejection and invalid status never proceed to transfer', async () => {
  for (const prepare of [
    async () => { throw httpError(403) },
    async () => ({ status: 'failed', reason: 'broken media' }),
    async () => ({ status: 'unexpected' }),
  ]) {
    await assert.rejects(awaitDownloadReady({ prepare, status: async () => ({}), checkActive: active, onProgress: () => {} }))
  }
})

test('a failed or invalid render reports through the translation catalog', async () => {
  const work = (state: Record<string, string>) =>
    awaitDownloadReady({ prepare: async () => state, status: async () => ({}), checkActive: active, onProgress: () => {} })
  await assert.rejects(work({ status: 'failed' }), /notifications\.downloadRenderFailed/)
  await assert.rejects(work({ status: 'failed', reason: 'broken media' }), /broken media/)
  await assert.rejects(work({ status: 'unexpected' }), /notifications\.downloadInvalidStatus/)
})
