// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Tests the start rung choice against a player size

import assert from 'node:assert/strict'
import test from 'node:test'
import { startLevelFor } from '@/lib/playerStartLevel'

const LADDER = [360, 480, 720, 1080, 2160]

test('the tallest rung that fits the player wins', () => {
  assert.equal(startLevelFor(LADDER, 1080), 3)
  assert.equal(startLevelFor(LADDER, 1000), 2)
  assert.equal(startLevelFor(LADDER, 4000), 4)
})

test('a rung exactly as tall as the player still fits', () => {
  assert.equal(startLevelFor(LADDER, 720), 2)
})

test('the smallest rung is used when nothing fits', () => {
  assert.equal(startLevelFor(LADDER, 200), 0)
  assert.equal(startLevelFor([1080, 720, 480], 200), 2)
})

test('manifest order does not matter', () => {
  assert.equal(startLevelFor([2160, 1080, 720, 480, 360], 1000), 2)
})

test('rungs without a height are skipped and an empty ladder stays automatic', () => {
  assert.equal(startLevelFor([0, 720, 0], 1080), 1)
  assert.equal(startLevelFor([0, 0], 1080), -1)
  assert.equal(startLevelFor([], 1080), -1)
})
