// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Tests for which browser errors reach the server log

import assert from 'node:assert/strict'
import test from 'node:test'

import { isOwnScriptError } from '@/lib/clientErrors'

const web = { protocol: 'https:', host: 'matinee.example.com' }

test('page errors worth reporting', async (tc) => {
  const cases = [
    { name: 'a Matinee chunk on the page host is reported', filename: 'https://matinee.example.com/_next/static/chunks/app-4f2a.js', page: web, want: true },
    { name: 'the dev server port is part of the host', filename: 'http://localhost:3000/_next/static/chunks/main.js', page: { protocol: 'http:', host: 'localhost:3000' }, want: true },
    { name: 'the iOS app scheme still counts as its own', filename: 'capacitor://localhost/_next/static/chunks/app.js', page: { protocol: 'capacitor:', host: 'localhost' }, want: true },
    { name: 'a script injected into the page is dropped', filename: 'https://matinee.example.com/audiobooks/detail?id=e658cc2d', page: web, want: false },
    { name: 'a cross-origin failure without a file is dropped', filename: '', page: web, want: false },
    { name: 'a browser extension script is dropped', filename: 'safari-web-extension://8a1c/content.js', page: web, want: false },
    { name: 'a next script on another host is dropped', filename: 'https://cdn.example.net/_next/static/chunks/app.js', page: web, want: false },
    { name: 'a host that only starts with the page host is dropped', filename: 'https://matinee.example.com.evil.test/_next/x.js', page: web, want: false },
  ]
  for (const c of cases) {
    await tc.test(c.name, () => assert.equal(isOwnScriptError(c.filename, c.page), c.want))
  }
})
