// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Tests for library defaults

import assert from 'node:assert/strict'
import test from 'node:test'

import { libraryFlag, showsInContinue } from '@/lib/librarySettings'

test('a stored boolean wins and anything else takes the fallback', () => {
  assert.equal(libraryFlag({ show_recently_added: false }, 'show_recently_added', true), false)
  assert.equal(libraryFlag({ show_recently_added: 'false' }, 'show_recently_added', true), true)
  assert.equal(libraryFlag(undefined, 'show_recently_added', true), true)
})

test('continue rows', async (t) => {
  const cases = [
    { name: 'music is out by default', library: { library_type: 'music' }, want: false },
    { name: 'music that opted in is shown', library: { library_type: 'music', advanced_settings: { show_in_continue: true } }, want: true },
    { name: 'audiobooks are in by default', library: { library_type: 'audiobooks' }, want: true },
    { name: 'a movie library that opted out is hidden', library: { library_type: 'movie', advanced_settings: { show_in_continue: false } }, want: false },
    { name: 'an unknown library is shown', library: undefined, want: true },
  ]
  for (const c of cases) {
    await t.test(c.name, () => assert.equal(showsInContinue(c.library), c.want))
  }
})
