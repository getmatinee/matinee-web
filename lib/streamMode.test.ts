// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Tests of the line that says how a running stream reaches its device

import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import type { StreamMode } from '@/lib/insightsFeed'
import { bitrateText, pictureClass, streamModeText } from '@/lib/streamMode'

const catalog: Record<string, string> = JSON.parse(readFileSync(new URL('../locales/en_US.json', import.meta.url), 'utf8'))
const t = (key: string, vars: Record<string, string> = {}) =>
  Object.entries(vars).reduce((text, [name, value]) => text.replace(`{${name}}`, value), catalog[key] ?? key)

test('a stream says what the device receives and why', async (tc) => {
  const cases: Array<{ name: string; mode: StreamMode; want: string }> = [
    { name: 'the untouched file', mode: { kind: 'original', video_codec: 'hevc', width: 3840, height: 1600, bitrate_kbps: 24_300 }, want: 'Original, 4K HEVC, 24 Mbit/s' },
    { name: 'an untouched song', mode: { kind: 'original', audio_codec: 'flac', bitrate_kbps: 912 }, want: 'Original, FLAC, 912 kbit/s' },
    { name: 'an original the server knows nothing about', mode: { kind: 'original' }, want: 'Original' },
    { name: 'a picture the device cannot play', mode: { kind: 'video', reason: 'video_codec', reason_codec: 'av1', video_codec: 'h264', width: 1920, height: 1080 }, want: 'Converted to 1080p H.264 because the device does not play this AV1 video' },
    { name: 'a quality the viewer picked', mode: { kind: 'video', reason: 'quality', video_codec: 'h264', width: 1280, height: 534 }, want: 'Converted to 720p H.264 because a lower quality is selected' },
    { name: 'only the sound', mode: { kind: 'audio', reason: 'audio_codec', reason_codec: 'dts', video_codec: 'h264', width: 1920, height: 800 }, want: 'Original picture with converted sound because the device does not play DTS sound' },
    { name: 'a smaller song', mode: { kind: 'audio', reason: 'quality', audio_codec: 'aac', bitrate_kbps: 192 }, want: 'Converted to AAC 192 kbit/s because a lower quality is selected' },
    { name: 'another container', mode: { kind: 'container', reason: 'container', reason_codec: 'mkv', video_codec: 'h264', width: 1920, height: 1080 }, want: 'Original in another container because the device does not open MKV files' },
    { name: 'a reason this version does not know', mode: { kind: 'video', reason: 'later', video_codec: 'h264', width: 1920, height: 1080 }, want: 'Converted to 1080p H.264' },
  ]
  for (const c of cases) await tc.test(c.name, () => assert.equal(streamModeText(c.mode, t, 'en-US'), c.want))
})

test('wide and upright pictures keep the class of their longer side', () => {
  assert.deepEqual([pictureClass(1920, 800), pictureClass(1080, 1920), pictureClass(1280, 534), pictureClass(720, 576), pictureClass(0, 0)], ['1080p', '1080p', '720p', '576p', ''])
})

test('bitrates follow the language and stay in kbit/s for music', () => {
  assert.equal(bitrateText(4250, 'de-DE'), '4,3 Mbit/s')
  assert.equal(bitrateText(320, 'de-DE'), '320 kbit/s')
})
