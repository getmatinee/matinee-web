// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// The player shows the poster saved with a download before the server copy, which offline only exists in the WebView cache

import assert from 'node:assert/strict'
import test from 'node:test'

import { playerCoverSource } from '@/lib/usePlayerCovers'

const local = 'https://localhost/_capacitor_file_/data/matinee/art/album-poster.jpg'
const server = 'https://matinee.test/api/assets?path=album.jpg&token=t&w=960'

test('player cover source', () => {
  const cases: Array<[string, Parameters<typeof playerCoverSource>, string | undefined]> = [
    ['a downloaded album never asks the server', ['matinee/art/album-poster.jpg', false, local, server], local],
    ['a saved poster still resolving draws the placeholder, not a request bound to fail offline', ['matinee/art/album-poster.jpg', false, null, server], undefined],
    ['a saved poster that failed to load falls back to the server copy', ['matinee/art/album-poster.jpg', true, local, server], server],
    ['an album that was not downloaded uses the server copy', [undefined, false, null, server], server],
    ['no poster anywhere draws the placeholder', [undefined, false, null, undefined], undefined],
  ]
  for (const [name, args, want] of cases) {
    assert.equal(playerCoverSource(...args), want, name)
  }
})
