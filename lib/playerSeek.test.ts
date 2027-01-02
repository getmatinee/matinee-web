// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Tests the rules behind the tap zones on the video picture

import assert from 'node:assert/strict'
import test from 'node:test'
import {
  accumulateTap,
  clampToDuration,
  isDoubleTap,
  mouseClick,
  NO_TAP_SEEK,
  outroSkipTarget,
  SEEK_STEP_SECONDS,
  seekZoneFor,
  TAP_WINDOW_MS,
} from '@/lib/playerSeek'

const W = 1000
const H = 600

test('the outer thirds seek and the middle is left alone', () => {
  assert.equal(seekZoneFor(10, 100, W, H), 'back')
  assert.equal(seekZoneFor(350, 100, W, H), 'back')
  assert.equal(seekZoneFor(351, 100, W, H), 'none')
  assert.equal(seekZoneFor(500, 100, W, H), 'none')
  assert.equal(seekZoneFor(649, 100, W, H), 'none')
  assert.equal(seekZoneFor(650, 100, W, H), 'forward')
  assert.equal(seekZoneFor(990, 100, W, H), 'forward')
})

test('the strip above the bottom edge belongs to the scrubber', () => {
  assert.equal(seekZoneFor(10, 511, W, H), 'back')
  assert.equal(seekZoneFor(10, 513, W, H), 'none')
  assert.equal(seekZoneFor(990, 513, W, H), 'none')
})

test('a box without a width never seeks', () => {
  assert.equal(seekZoneFor(10, 10, 0, H), 'none')
})

test('taps in one zone add up while the burst lasts', () => {
  let burst = accumulateTap(NO_TAP_SEEK, 'back', 1000)
  assert.equal(burst.offset, -SEEK_STEP_SECONDS)
  burst = accumulateTap(burst, 'back', 1200)
  assert.equal(burst.offset, -20)
  burst = accumulateTap(burst, 'back', 1400)
  assert.equal(burst.offset, -30)
})

test('a tap after the window starts the jump over', () => {
  const first = accumulateTap(NO_TAP_SEEK, 'forward', 1000)
  const late = accumulateTap(first, 'forward', 1000 + TAP_WINDOW_MS + 1)
  assert.equal(late.offset, SEEK_STEP_SECONDS)
})

test('tapping the other side turns the jump around instead of cancelling it', () => {
  const back = accumulateTap(accumulateTap(NO_TAP_SEEK, 'back', 1000), 'back', 1100)
  assert.equal(back.offset, -20)
  const turned = accumulateTap(back, 'forward', 1200)
  assert.equal(turned.offset, SEEK_STEP_SECONDS)
  assert.equal(turned.zone, 'forward')
})

test('a tap outside the zones ends the burst', () => {
  const burst = accumulateTap(NO_TAP_SEEK, 'forward', 1000)
  assert.deepEqual(accumulateTap(burst, 'none', 1100), NO_TAP_SEEK)
})

test('only the second tap of a pair seeks, and only inside the window', () => {
  assert.equal(isDoubleTap(NO_TAP_SEEK, 1000), false)
  const tapped = { ...NO_TAP_SEEK, lastAt: 1000 }
  assert.equal(isDoubleTap(tapped, 1000 + TAP_WINDOW_MS), true)
  assert.equal(isDoubleTap(tapped, 1000 + TAP_WINDOW_MS + 1), false)
})

test('a jump stays inside the file', () => {
  assert.equal(clampToDuration(-5, 3600), 0)
  assert.equal(clampToDuration(4000, 3600), 3600)
  assert.equal(clampToDuration(120, 0), 120)
})

test('a double click needs two clicks inside the window, and a third starts a new pair', () => {
  const first = mouseClick(0, 1000)
  assert.deepEqual(first, { double: false, lastAt: 1000 })
  const second = mouseClick(first.lastAt, 1000 + TAP_WINDOW_MS)
  assert.deepEqual(second, { double: true, lastAt: 0 })
  assert.equal(mouseClick(second.lastAt, 1100 + TAP_WINDOW_MS).double, false)
  assert.equal(mouseClick(1000, 1000 + TAP_WINDOW_MS + 1).double, false)
})

test('skipping the credits keeps a scene that follows them', () => {
  assert.equal(outroSkipTarget(5400, 5520), 5400)
  assert.equal(outroSkipTarget(5400, 5411), 5400)
})

test('skipping credits that run to the end finishes the title', () => {
  assert.equal(outroSkipTarget(5400, 5410), 5410)
  assert.equal(outroSkipTarget(5400, 5400), 5400)
  assert.equal(outroSkipTarget(5405, 5400), 5400)
})
