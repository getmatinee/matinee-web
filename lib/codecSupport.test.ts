// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Tests for the codecs this browser reports to the server

import assert from 'node:assert/strict'
import test from 'node:test'

import { audioCodecsFrom, containersFrom, hlsAudioCodecsFrom, videoCodecsFrom, videoLimitsFrom, type MimeProbe } from '@/lib/codecSupport'

const nothing: MimeProbe = () => false
const everything: MimeProbe = () => true

function probeFor(...accepted: string[]): MimeProbe {
  return (mime) => accepted.some((fragment) => mime.includes(fragment))
}

test('a runtime that answers nothing still claims the legacy set', () => {
  assert.deepEqual(videoCodecsFrom(nothing), ['h264'])
  assert.deepEqual(audioCodecsFrom(nothing), ['aac'])
  assert.deepEqual(containersFrom(nothing), ['mp4'])
})

test('a Chromium-shaped runtime never claims AC-3', () => {
  const probe = probeFor('mp4a.40.2', 'opus', 'vorbis', 'flac', 'vp9')
  const audio = audioCodecsFrom(probe)
  assert.ok(!audio.includes('ac3'), 'Chromium was granted AC-3')
  assert.ok(!audio.includes('eac3'), 'Chromium was granted E-AC-3')
  assert.ok(audio.includes('aac'))
  assert.ok(audio.includes('opus'))
})

test('a Safari-shaped runtime claims HEVC and the Dolby codecs', () => {
  const probe = probeFor('hvc1', 'ac-3', 'ec-3', 'alac')
  assert.deepEqual(videoCodecsFrom(probe), ['h264', 'hevc'])
  const audio = audioCodecsFrom(probe)
  for (const codec of ['aac', 'ac3', 'eac3', 'alac']) {
    assert.ok(audio.includes(codec), `Safari lost ${codec}`)
  }
})

// Phone shells bundle this export, so an mkv claim would have them store original bytes they cannot play
test('no runtime ever claims Matroska', () => {
  for (const probe of [nothing, everything, probeFor('matroska', 'x-matroska', 'mkv')]) {
    assert.ok(!containersFrom(probe).includes('mkv'))
  }
})

test('an HLS session through hls.js is offered AC-3 at most, and never E-AC-3, which hls.js cannot take out of a transport stream', () => {
  const dolby = probeFor('ac-3', 'ec-3')
  assert.deepEqual(hlsAudioCodecsFrom(dolby, dolby), ['ac3'])
  assert.deepEqual(hlsAudioCodecsFrom(probeFor('mp4a'), dolby), [], 'a media source without AC-3 keeps the AAC renditions, whatever the element plays from a file')
})

test('a browser that plays HLS itself is offered the Dolby codecs its element decodes', () => {
  assert.deepEqual(hlsAudioCodecsFrom(null, probeFor('ac-3', 'ec-3')), ['ac3', 'eac3'])
  assert.deepEqual(hlsAudioCodecsFrom(null, probeFor('ac-3')), ['ac3'])
  assert.deepEqual(hlsAudioCodecsFrom(null, nothing), [])
})

test('webm is claimed only when the runtime accepts it', () => {
  assert.deepEqual(containersFrom(probeFor('video/webm')), ['mp4', 'webm'])
  assert.deepEqual(containersFrom(probeFor('video/mp4')), ['mp4'])
})

test('a probe that throws is treated as a no', () => {
  const throwing: MimeProbe = () => {
    throw new Error('WebView refused to answer')
  }
  assert.throws(() => videoCodecsFrom(throwing))
})

test('every advertised codec uses the server spelling', () => {
  const audio = audioCodecsFrom(everything)
  for (const codec of audio) {
    assert.match(codec, /^[a-z0-9]+$/, `${codec} is not an ffprobe-style token`)
  }
  assert.equal(audio[0], 'aac', 'aac must stay the floor of the list')
})

test('software decoding counts up to full HD and a hardware decoder up to what it plays smoothly', async () => {
  const limits = await videoLimitsFrom(async ({ video }) => ({
    supported: !video.contentType.includes('.10"'),
    smooth: video.height < 2160 || video.framerate <= 30,
    powerEfficient: video.contentType.includes('vp09'),
  }), true)
  assert.deepEqual(limits, [
    'h264:1920x1080:60:8', 'h264:1080x1920:60:8',
    'hevc:1920x1080:60:8', 'hevc:1080x1920:60:8', 'hevc:1920x1080:60:10:hdr', 'hevc:1080x1920:60:10:hdr',
    'av1:1920x1080:60:8', 'av1:1080x1920:60:8',
    'vp9:1920x1080:60:8', 'vp9:1080x1920:60:8', 'vp9:2560x1440:60:8', 'vp9:1440x2560:60:8', 'vp9:3840x2160:30:8', 'vp9:2160x3840:30:8',
  ])
})

test('HDR is claimed only for ten bits on a screen that shows it', async () => {
  const hevcOnly = async ({ video }: { video: { contentType: string; height: number } }) => ({ supported: video.contentType.includes('hvc1') && video.height <= 1080, smooth: true, powerEfficient: true })
  assert.deepEqual(await videoLimitsFrom(hevcOnly, true), ['hevc:1920x1080:60:8', 'hevc:1080x1920:60:8', 'hevc:1920x1080:60:10:hdr', 'hevc:1080x1920:60:10:hdr'])
  assert.deepEqual(await videoLimitsFrom(hevcOnly, false), ['hevc:1920x1080:60:8', 'hevc:1080x1920:60:8', 'hevc:1920x1080:60:10', 'hevc:1080x1920:60:10'])
})

test('a browser that refuses the question claims no size at all', async () => {
  assert.deepEqual(await videoLimitsFrom(async () => { throw new TypeError('invalid configuration') }, true), [])
  assert.deepEqual(await videoLimitsFrom(async () => ({ supported: true, smooth: false, powerEfficient: true }), true), [])
})
