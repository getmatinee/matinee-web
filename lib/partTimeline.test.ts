// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Tests for resume and remaining time across parts

import assert from 'node:assert/strict'
import test from 'node:test'

import { summarizePartsPlayback, type MediaPart, type PartPlaybackState } from '@/lib/partTimeline'

const single: MediaPart[] = [{ id: 'a', durationSeconds: 6000 }]
const stacked: MediaPart[] = [
  { id: 'a', durationSeconds: 3000 },
  { id: 'b', durationSeconds: 3000 },
]

const cases: Array<{
  name: string
  parts: MediaPart[]
  states: PartPlaybackState[]
  resumeFileId: string | null
  remainingSeconds: number | undefined
}> = [
  {
    name: 'a title nobody has started has no summary, so the page shows the full runtime',
    parts: single,
    states: [],
    resumeFileId: null,
    remainingSeconds: undefined,
  },
  {
    name: 'a single file left mid-way has its runtime minus the position ahead',
    parts: single,
    states: [{ media_file_id: 'a', current_time_seconds: 1500, progress_percent: 25 }],
    resumeFileId: 'a',
    remainingSeconds: 4500,
  },
  {
    name: 'a watched single file has nothing ahead even with a stale position',
    parts: single,
    states: [{ media_file_id: 'a', watched: true, current_time_seconds: 120 }],
    resumeFileId: 'a',
    remainingSeconds: 0,
  },
  {
    name: 'a position past the runtime never turns the remainder negative',
    parts: single,
    states: [{ media_file_id: 'a', current_time_seconds: 7000 }],
    resumeFileId: 'a',
    remainingSeconds: 0,
  },
  {
    name: 'a stacked title counts a watched first part and the position in the second',
    parts: stacked,
    states: [
      { media_file_id: 'a', watched: true },
      { media_file_id: 'b', current_time_seconds: 600, last_played_at: '2026-09-26T10:00:00Z' },
    ],
    resumeFileId: 'b',
    remainingSeconds: 2400,
  },
  {
    name: 'a file without a runtime leaves the remainder unknown',
    parts: [{ id: 'a' }],
    states: [{ media_file_id: 'a', current_time_seconds: 60 }],
    resumeFileId: 'a',
    remainingSeconds: undefined,
  },
]

for (const c of cases) {
  test(c.name, () => {
    const summary = summarizePartsPlayback(c.parts, c.states)
    assert.equal(summary?.resumeFileId ?? null, c.resumeFileId)
    assert.equal(summary?.remainingSeconds, c.remainingSeconds)
  })
}
