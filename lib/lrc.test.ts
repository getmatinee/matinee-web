// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Tests for the LRC parser and the current line

import test from 'node:test'
import assert from 'node:assert/strict'

import { activeLrcIndex, parseLrc } from '@/lib/lrc'

test('timestamped lines parse as timed lyrics', () => {
  const parsed = parseLrc('[00:12.00] Wenn ein Wimpernschlag\n[00:18.50] Dem anderen folgt')
  assert.equal(parsed.synced, true)
  if (!parsed.synced) return
  assert.deepEqual(
    parsed.lines.map((line) => [line.time, line.text]),
    [
      [12, 'Wenn ein Wimpernschlag'],
      [18.5, 'Dem anderen folgt'],
    ],
  )
})

test('a single timestamp is not enough to follow the music', () => {
  assert.equal(parseLrc('[00:12.00] Wenn ein Wimpernschlag').synced, false)
})

test('plain words stay plain', () => {
  const parsed = parseLrc('Wenn ein Wimpernschlag\nDem anderen folgt')
  assert.equal(parsed.synced, false)
  if (parsed.synced) return
  assert.match(parsed.text, /Wimpernschlag/)
})

test('the active line is the last one whose time has come', () => {
  const lines = [
    { time: 0, text: 'one' },
    { time: 10, text: 'two' },
    { time: 20, text: 'three' },
  ]
  assert.equal(activeLrcIndex(lines, 0), 0)
  assert.equal(activeLrcIndex(lines, 9), 0)
  assert.equal(activeLrcIndex(lines, 10), 1)
  assert.equal(activeLrcIndex(lines, 100), 2)
})

test('a line turns over a moment early rather than late', () => {
  assert.equal(activeLrcIndex([{ time: 0, text: 'one' }, { time: 10, text: 'two' }], 9.9), 1)
})

test('nothing is active before the first line', () => {
  assert.equal(activeLrcIndex([{ time: 5, text: 'one' }], 0), -1)
  assert.equal(activeLrcIndex([], 30), -1)
})
