// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Tests the ceiling that keeps the quality menu from offering rungs a source cannot fill

import assert from 'node:assert/strict'
import { test } from 'node:test'
import { pictureQuality, qualityCeiling, rungsBelow } from '@/lib/qualityRungs'

const values = (ceiling: number | null) => rungsBelow(ceiling).map((rung) => rung.value)

function ceiling(
  trackHeight: number | null,
  playingHeight: number | null,
  quality: string,
  directPlay: boolean,
  serverHeight: number | null = null,
): number | null {
  return qualityCeiling({ serverHeight, trackHeight, playingHeight, quality, directPlay })
}

test('a picture is named by its short side', () => {
  assert.equal(pictureQuality({ width: 1920, height: 1080 }), 1080)
  assert.equal(pictureQuality({ width: 1080, height: 1920 }), 1080)
  assert.equal(pictureQuality({ height: 720 }), 720)
  assert.equal(pictureQuality({}), 0)
})

test('a known source height hides every rung at or above it', () => {
  assert.deepEqual(values(ceiling(480, 480, 'original', false)), [])
  assert.deepEqual(values(ceiling(1080, null, 'original', false)), ['720p', '480p'])
})

test('direct play of a 480p source without a track list offers no rung', () => {
  assert.equal(ceiling(null, 480, 'original', true), 480)
  assert.deepEqual(values(ceiling(null, 480, 'original', true)), [])
})

test('an original-quality transcode plays the source height', () => {
  assert.deepEqual(values(ceiling(null, 480, 'original', false)), [])
  assert.deepEqual(values(ceiling(null, 720, 'original', false)), ['480p'])
})

test('a transcode playing below its rung was capped by the source', () => {
  assert.equal(ceiling(null, 480, '1080p', false), 480)
  assert.deepEqual(values(ceiling(null, 480, '1080p', false)), [])
})

test('a transcode filling its rung leaves the ceiling open', () => {
  assert.equal(ceiling(null, 720, '720p', false), null)
  assert.deepEqual(values(null), ['2160p', '1080p', '720p', '480p'])
})

test('nothing playing yet offers every rung', () => {
  assert.equal(ceiling(null, null, '1080p', false), null)
})

// The track list of an HLS transcode only knows its rendition, while the server knows the file
test('the source height from the stream session beats the track list', () => {
  assert.equal(ceiling(720, 720, '720p', false, 1080), 1080)
  assert.deepEqual(values(ceiling(720, 720, '720p', false, 1080)), ['720p', '480p'])
})

test('the source height from the stream session beats the playing-height guess', () => {
  assert.equal(ceiling(null, 480, '1080p', false, 2160), 2160)
  assert.equal(ceiling(null, 1080, 'original', true, 1080), 1080)
})

test('without a source height from the server the track list still decides', () => {
  assert.equal(ceiling(1080, 720, '720p', false, null), 1080)
})
