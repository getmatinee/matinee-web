// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Tests for what the quality menu of the video player offers and which choice opens a new stream session

import assert from 'node:assert/strict'
import { test } from 'node:test'
import { isSessionQuality, sessionQualityOptions, transcodeQualityOptions } from '@/lib/playerQuality'

const values = (options: Array<{ value: string }>) => options.map((option) => option.value).join(' ')

test('a file that plays untouched offers the original and the rungs below its height', () => {
  const cases: Array<{ name: string; height: number | undefined; want: string }> = [
    { name: 'a 4K source', height: 2160, want: 'original 1080p 720p 480p' },
    { name: 'a 1080p source', height: 1080, want: 'original 720p 480p' },
    { name: 'a scope film of 800 lines', height: 800, want: 'original 720p 480p' },
    { name: 'a 720p source', height: 720, want: 'original 480p' },
    { name: 'a source with nothing below it', height: 480, want: '' },
    { name: 'a source of unknown height', height: undefined, want: 'original 2160p 1080p 720p 480p' },
  ]
  for (const c of cases) {
    assert.equal(values(sessionQualityOptions(c.height, 'Original')), c.want, c.name)
  }
  assert.equal(sessionQualityOptions(1080, 'Original')[0].label, 'Original')
})

test('a transcode opened below the original offers the way back before its levels', () => {
  const levels = [{ label: 'Auto', value: '-1' }, { label: '720p', value: '0', height: 720 }, { label: '480p', value: '1', height: 480 }]
  assert.equal(values(transcodeQualityOptions(levels, 'original', 'Original')), '-1 0 1')
  assert.equal(values(transcodeQualityOptions(levels, '720p', 'Original')), 'original -1 0 1')
})

test('the original and the rungs open a new session, and a level of the transcode does not', () => {
  for (const value of ['original', '2160p', '1080p', '720p', '480p']) {
    assert.equal(isSessionQuality(value), true, value)
  }
  for (const value of ['-1', '0', '3', '360p', '']) {
    assert.equal(isSessionQuality(value), false, value)
  }
})
