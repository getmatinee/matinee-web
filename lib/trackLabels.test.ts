// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Covers the track preselection rules that pick the audio and subtitle track a viewer lands on

import test from 'node:test'
import assert from 'node:assert/strict'
import {
  audioTrackLabel,
  channelLabel,
  localeToIso6392B,
  renderableSubtitles,
  subtitleTrackLabel,
} from '@/lib/trackLabels'



test('every UI locale maps to a content-language fallback, whatever its region', () => {
  for (const [locale, code] of [['en', 'eng'], ['de', 'ger'], ['it', 'ita'], ['es', 'spa'], ['fr', 'fre'], ['de-DE', 'ger'], ['de-CH', 'ger'], ['en_US', 'eng']]) {
    assert.equal(localeToIso6392B(locale), code)
    assert.equal(localeToIso6392B(locale.toUpperCase()), code)
  }
  assert.equal(localeToIso6392B('xx'), undefined)
})

test('channel layouts read as a viewer expects, not as ffprobe wrote them', () => {
  assert.equal(channelLabel('5.1(side)'), '5.1')
  assert.equal(channelLabel('7.1(wide)'), '7.1')
  assert.equal(channelLabel('5.1'), '5.1')
  assert.equal(channelLabel('stereo'), '')
  assert.equal(channelLabel('mono'), 'Mono')
  assert.equal(channelLabel('quad'), '4.0')
  assert.equal(channelLabel('6'), '5.1')
  assert.equal(channelLabel('8'), '7.1')
  assert.equal(channelLabel('2'), '')
  assert.equal(channelLabel('1'), 'Mono')
  assert.equal(channelLabel(''), '')
  assert.equal(channelLabel(null), '')
})

const translate = (key: string, vars?: Record<string, string>) =>
  key === 'player.audioTrackN' ? `Tonspur ${vars?.n}` : key === 'player.subtitleTrackN' ? `Untertitel ${vars?.n}` : key

test('an audio track reads as its language and layout', () => {
  assert.equal(audioTrackLabel(0, undefined, { language: 'ger', channels: '5.1(side)' }, translate), 'Deutsch 5.1')
  assert.equal(audioTrackLabel(0, undefined, { language: 'eng', channels: 'stereo' }, translate), 'English')
  assert.equal(audioTrackLabel(0, undefined, { language: 'jpn', channels: 'mono' }, translate), '日本語 Mono')
})

test('a track with neither language nor name falls back to its number in the interface language', () => {
  assert.equal(audioTrackLabel(1, undefined, undefined, translate), 'Tonspur 2')
  assert.equal(subtitleTrackLabel(2, undefined, undefined, translate), 'Untertitel 3')
})

test('a forced subtitle says so in the interface language', () => {
  const t = (key: string) => (key === 'subtitles.forced' ? 'Erzwungen' : key)
  assert.equal(subtitleTrackLabel(0, undefined, { language: 'ger', forced_track: true }, t), 'Deutsch (Erzwungen)')
  assert.equal(subtitleTrackLabel(0, undefined, { language: 'ger' }, t), 'Deutsch')
})

test('image subtitles are not offered, because nothing can show them', () => {
  const tracks = [
    { language: 'eng', codec: 'subrip', playable: true },
    { language: 'ara', codec: 'hdmv_pgs_subtitle', playable: false },
    { language: 'ger', codec: 'ass', playable: true },
  ]
  assert.deepEqual(
    renderableSubtitles(tracks).map((t) => t.language),
    ['eng', 'ger'],
  )
  // An older server sends no flag, and then nothing is hidden
  assert.equal(renderableSubtitles([{ language: 'eng' }]).length, 1)
})
