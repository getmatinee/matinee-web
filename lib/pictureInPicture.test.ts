// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Tests for picture-in-picture in each kind of web view

import assert from 'node:assert/strict'
import test from 'node:test'

import { pictureInPictureMode } from '@/lib/pictureInPicture'

type Probe = { webkitSupportsPresentationMode: (mode: string) => boolean }
const webkit: Probe = { webkitSupportsPresentationMode: (mode) => mode === 'picture-in-picture' }
const noWebkit: Probe = { webkitSupportsPresentationMode: () => false }

test('each web view gets the picture-in-picture it can actually start', () => {
  const cases: Array<[string, { pictureInPictureEnabled?: boolean }, Probe | null, boolean, string | null]> = [
    ['a browser with the standard API uses it', { pictureInPictureEnabled: true }, webkit, false, 'standard'],
    ['a web view with the standard API never needs the app plugin', { pictureInPictureEnabled: true }, noWebkit, true, 'standard'],
    ['the iPhone web view falls back to the WebKit presentation mode', {}, webkit, false, 'webkit'],
    ['a disabled standard API still leaves the WebKit mode', { pictureInPictureEnabled: false }, webkit, false, 'webkit'],
    ['the Android WebView uses the app plugin', { pictureInPictureEnabled: false }, noWebkit, true, 'android'],
    ['a web view without any of them shows no button', {}, null, false, null],
  ]
  for (const [name, doc, probe, android, expected] of cases) {
    assert.equal(pictureInPictureMode(doc, probe, android), expected, name)
  }
})
