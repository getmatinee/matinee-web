// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Sign-in destinations stay inside the app and cannot send the user back into another sign-in route

import assert from 'node:assert/strict'
import test from 'node:test'
import { authReturnPath, clearAuthReturn, isAuthPath, isBackRootPath, loginPath, rememberAuthReturn, safeAuthReturn } from '@/lib/authRedirect'

test('a page with a query survives a sign-in redirect complete', () => {
  const target = '/tv/detail?id=42'
  assert.equal(safeAuthReturn(target), target)
  assert.equal(authReturnPath(loginPath(target).split('?')[1]), target)
  assert.equal(loginPath('/'), '/login')
})

test('external destinations and authentication loops return home', () => {
  for (const target of [null, '', '//evil.test/tv', '/\\evil.test/tv', 'https://evil.test', 'javascript:alert(1)', '/\tevil.test', '/login', '/login?returnTo=/tv', '/register', '/reset-password', '/connect', '/a/../login']) {
    assert.equal(safeAuthReturn(target), '/', String(target))
  }
})

test('external sign-in retains its destination only until the authenticated page opens', () => {
  const values = new Map<string, string>()
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'sessionStorage')
  Object.defineProperty(globalThis, 'sessionStorage', { configurable: true, value: {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => values.set(key, value),
    removeItem: (key: string) => values.delete(key),
  } })
  try {
    rememberAuthReturn('/tv/detail?id=42')
    assert.equal(authReturnPath('?sso_ticket=one'), '/tv/detail?id=42')
    assert.equal(authReturnPath('?returnTo=https://evil.test'), '/')
    clearAuthReturn()
    assert.equal(authReturnPath('?sso_ticket=two'), '/')
  } finally {
    if (previous) Object.defineProperty(globalThis, 'sessionStorage', previous)
    else Reflect.deleteProperty(globalThis, 'sessionStorage')
  }
})

test('every sign-in route is an auth path, and a route that only shares its prefix is not', () => {
  for (const path of ['/login', '/register', '/reset-password', '/connect', '/login/']) assert.equal(isAuthPath(path), true, path)
  for (const path of ['/', '/settings', '/loginx', '/connected', null, undefined]) assert.equal(isAuthPath(path), false, String(path))
})

test('the back gesture offers to exit only from home and the first sign-in screens', () => {
  for (const path of ['/', '/connect', '/login']) assert.equal(isBackRootPath(path), true, path)
  for (const path of ['/register', '/reset-password', '/movies', '/login/', null]) assert.equal(isBackRootPath(path), false, String(path))
})
