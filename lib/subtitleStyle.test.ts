// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Tests for subtitle styles and their default

import assert from 'node:assert/strict'
import test from 'node:test'

import { subtitleCueStyle } from '@/lib/subtitleStyle'
import { DEFAULT_SUBTITLE_APPEARANCE, readPreferences } from '@/lib/userPreferences'

test('a new account draws white text on a shaded box', () => {
  const prefs = readPreferences({})
  assert.deepEqual(
    { size: prefs.subtitle_size, color: prefs.subtitle_color, background: prefs.subtitle_background },
    { size: 'medium', color: 'white', background: 'translucent' },
  )
  const { className, style } = subtitleCueStyle(DEFAULT_SUBTITLE_APPEARANCE)
  assert.match(className, /bg-scrim-70/)
  assert.equal(style.color, '#FFFFFF')
  assert.equal(style.textShadow, undefined)
})

test('an unknown choice from a newer server falls back to the default', () => {
  const prefs = readPreferences({ subtitle_size: 'gigantic', subtitle_color: 'magenta', subtitle_background: 'blur' })
  assert.equal(prefs.subtitle_size, 'medium')
  assert.equal(prefs.subtitle_color, 'white')
  assert.equal(prefs.subtitle_background, 'translucent')
})

test('text without a box gets its own dark edge', () => {
  const { className, style } = subtitleCueStyle({ ...DEFAULT_SUBTITLE_APPEARANCE, subtitle_background: 'outline' })
  assert.doesNotMatch(className, /bg-/)
  assert.ok(style.textShadow, 'outline text needs a shadow to stay legible on a bright scene')
})

test('the size choice scales the viewport-relative cue size', () => {
  const large = subtitleCueStyle({ ...DEFAULT_SUBTITLE_APPEARANCE, subtitle_size: 'extra_large' })
  assert.equal(large.style.fontSize, 'calc(max(1rem, min(4.5vh, 2.5vw)) * 1.5)')
  const compact = subtitleCueStyle(DEFAULT_SUBTITLE_APPEARANCE, true)
  assert.equal(compact.style.fontSize, 'calc(max(0.6rem, min(4.5vh, 2.5vw)) * 1)')
})
