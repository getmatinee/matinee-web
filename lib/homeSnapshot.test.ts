// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Remembered home rows belong to one account in one Kids mode

import assert from 'node:assert/strict'
import test from 'node:test'
import { getSessionScope } from '@/lib/api'
import { homeScope, rememberHome, rememberedHome } from '@/lib/homeSnapshot'
import { rememberKidsPolicy } from '@/lib/offline/kidsPolicy'

const store = new Map<string, string>()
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

function signIn(id: string): void {
  store.set('token', `token-${id}`)
  store.set('user', JSON.stringify({ id }))
}

function kids(active: boolean): void {
  rememberKidsPolicy(getSessionScope() as string, { active })
}

test('home rows come back to the account that loaded them', () => {
  signIn('anna')
  rememberHome(homeScope(), ['row'])
  assert.deepEqual(rememberedHome(), ['row'])
})

test('another account and a signed-out browser see none of them', () => {
  signIn('anna')
  rememberHome(homeScope(), ['row'])
  signIn('ben')
  assert.equal(rememberedHome(), null)
  store.clear()
  assert.equal(rememberedHome(), null)
})

test('Kids mode never shows the rows from before it was switched on', () => {
  signIn('anna')
  kids(false)
  const before = homeScope()
  rememberHome(before, ['row for adults'])
  kids(true)
  assert.equal(rememberedHome(), null)
  rememberHome(before, ['late answer for adults'])
  assert.equal(rememberedHome(), null)
})
