// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Tests for the fullscreen a browser can offer and for who paints the subtitles in it

import assert from 'node:assert/strict'
import test from 'node:test'

import { fullscreenMode } from '@/lib/fullscreen'
import { presentedOutsidePage } from '@/lib/pictureInPicture'

const webkit = { webkitEnterFullscreen: () => {} }

test('each browser gets the fullscreen it can actually start', () => {
  const cases: Array<[string, boolean, typeof webkit | object | null, string | null]> = [
    ['a browser that can enlarge the whole player does so', true, {}, 'element'],
    ['an iPad or a Mac keeps the player controls although its video could go alone', true, webkit, 'element'],
    ['an iPhone enlarges the video element', false, webkit, 'video'],
    ['a browser without any of them shows no button', false, {}, null],
    ['a page without a video element shows no button', false, null, null],
  ]
  for (const [name, elementEnabled, probe, expected] of cases) {
    assert.equal(fullscreenMode(elementEnabled, probe), expected, name)
  }
})

test('WebKit paints the subtitles itself wherever the page cannot', () => {
  const cases: Array<[string | undefined, boolean]> = [
    ['fullscreen', true],
    ['picture-in-picture', true],
    ['inline', false],
    [undefined, false],
  ]
  for (const [webkitPresentationMode, expected] of cases) {
    assert.equal(presentedOutsidePage({ webkitPresentationMode }), expected, String(webkitPresentationMode))
  }
})
