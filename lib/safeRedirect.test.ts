// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Tests for plugin redirects

import assert from 'node:assert/strict'
import test from 'node:test'

import { safeRedirect } from '@/lib/safeRedirect'

const base = 'https://media.example.com/settings/plugins'

test('web addresses and paths are followed', () => {
  assert.equal(safeRedirect('https://accounts.spotify.com/authorize?x=1', base), 'https://accounts.spotify.com/authorize?x=1')
  assert.equal(safeRedirect('/settings/plugins?connected=1', base), 'https://media.example.com/settings/plugins?connected=1')
})

test('script and data schemes are refused in every spelling', () => {
  for (const target of ['javascript:alert(1)', 'JaVaScRiPt:alert(1)', ' javascript:alert(1)', '\tjavascript:alert(1)', 'java\nscript:alert(1)', 'data:text/html,<b>x</b>']) {
    assert.equal(safeRedirect(target, base), null, target)
  }
})
