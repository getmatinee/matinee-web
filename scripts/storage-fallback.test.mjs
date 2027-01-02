// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Runs the inline storage script against browsers that block their storage, have no room left or work as usual

import assert from 'node:assert/strict'
import test from 'node:test'
import vm from 'node:vm'
import { STORAGE_FALLBACK_SCRIPT } from '../app/storageFallback.ts'

function run(define) {
  const window = {}
  for (const name of ['localStorage', 'sessionStorage']) Object.defineProperty(window, name, { configurable: true, ...define() })
  vm.runInNewContext(STORAGE_FALLBACK_SCRIPT, { window })
  return window
}

test('a browser that blocks its storage gets one that lasts for the visit', () => {
  const { localStorage, sessionStorage } = run(() => ({ get() { throw new Error('The operation is insecure') } }))
  assert.equal(localStorage.getItem('token'), null)
  localStorage.setItem('token', 1)
  localStorage.setItem('user', 'demo')
  assert.equal(localStorage.getItem('token'), '1')
  assert.deepEqual([localStorage.length, localStorage.key(1), localStorage.key(2)], [2, 'user', null])
  assert.deepEqual([...Object.keys(localStorage)], ['token', 'user'])
  assert.equal(sessionStorage.getItem('token'), null)
  localStorage.removeItem('token')
  assert.equal(localStorage.getItem('token'), null)
  localStorage.clear()
  assert.equal(localStorage.length, 0)
})

test('a full storage stays readable, and what follows is kept for the visit', () => {
  const full = () => {
    const store = { token: 'kept' }
    for (const [name, value] of Object.entries({
      getItem: (key) => store[key] ?? null,
      setItem: () => { throw new Error('QuotaExceededError') },
      removeItem: () => {},
    })) Object.defineProperty(store, name, { value })
    return { value: store }
  }
  const { localStorage } = run(full)
  assert.equal(localStorage.getItem('token'), 'kept')
  localStorage.setItem('volume', '0.5')
  assert.equal(localStorage.getItem('volume'), '0.5')
})

test('a storage that works is left alone and keeps no trace of the check', () => {
  const entries = new Map()
  const real = { setItem: (key, value) => entries.set(key, value), removeItem: (key) => entries.delete(key) }
  assert.equal(run(() => ({ value: real })).localStorage, real)
  assert.equal(entries.size, 0)
})
