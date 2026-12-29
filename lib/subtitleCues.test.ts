// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Tests for the position of subtitle cues

import assert from 'node:assert/strict'
import test from 'node:test'

import { cuePlacement, cuesActiveAt, formatSubtitleOffset, stepSubtitleOffset, SUBTITLE_OFFSET_LIMIT_MS } from '@/lib/subtitleCues'

test('a cue keeps the side of the stage its line setting names', () => {
  const cases: Array<[string, { line: number | 'auto'; snapToLines: boolean }, 'top' | 'bottom']> = [
    ['the default auto line is dialogue at the bottom', { line: 'auto', snapToLines: true }, 'bottom'],
    ['a line number counted from the top stays at the top', { line: 0, snapToLines: true }, 'top'],
    ['a line number counted from the bottom stays at the bottom', { line: -1, snapToLines: true }, 'bottom'],
    ['a percentage in the upper half is a top cue', { line: 10, snapToLines: false }, 'top'],
    ['a percentage in the lower half is dialogue', { line: 90, snapToLines: false }, 'bottom'],
  ]
  for (const [name, cue, want] of cases) {
    assert.equal(cuePlacement(cue), want, name)
  }
})

test('a later offset shows a cue when the picture reaches its time plus the offset', () => {
  const cues = [
    { startTime: 10, endTime: 12, text: 'first' },
    { startTime: 12, endTime: 15, text: 'second' },
  ]
  const at = (time: number, offset: number) => cuesActiveAt(cues, time, offset).map((cue) => cue.text)
  assert.deepEqual(at(10.5, 0), ['first'])
  assert.deepEqual(at(10.5, 1), [], 'one second later the first cue has not started yet')
  assert.deepEqual(at(11.5, 1), ['first'])
  assert.deepEqual(at(12.5, 1), ['first'], 'the first cue now ends a second later too')
  assert.deepEqual(at(10.5, -1.5), ['second'], 'an earlier offset pulls the next cue forward')
  assert.deepEqual(cuesActiveAt(null, 10, 0), [])
})

test('the offset moves in quarter seconds and stops at five minutes', () => {
  assert.equal(stepSubtitleOffset(0, 1), 250)
  assert.equal(stepSubtitleOffset(250, -2), -250)
  assert.equal(stepSubtitleOffset(SUBTITLE_OFFSET_LIMIT_MS, 1), SUBTITLE_OFFSET_LIMIT_MS)
  assert.equal(stepSubtitleOffset(-SUBTITLE_OFFSET_LIMIT_MS, -1), -SUBTITLE_OFFSET_LIMIT_MS)
  assert.equal(formatSubtitleOffset(1250), '+1.25 s')
  assert.equal(formatSubtitleOffset(-500), '-0.50 s')
  assert.equal(formatSubtitleOffset(0), '0.00 s')
})
