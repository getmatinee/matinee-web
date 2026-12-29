// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

import assert from 'node:assert/strict'
import test from 'node:test'
import { burnIndex, carrySubtitleChoice, defaultSubtitleChoice, directSubtitleSource, selectedSubtitleOption, subtitleMetadata, subtitlesOff, textSubtitleKey } from '@/lib/playerSubtitles'

const bitmap = { track_index: 2, language: 'ger', burn_in: true, playable: true, forced_track: true }
const text = { track_index: 3, language: 'eng', title: 'English', playable: true }

test('bitmap defaults retain their stream index, language and forced flag', () => {
  const choice = defaultSubtitleChoice([bitmap, text], { audioLanguage: 'eng', subtitleLanguage: 'deu', subtitleForced: true })
  assert.deepEqual(choice, { value: 'burn:2', language: 'ger', forced: true })
  assert.equal(burnIndex(choice), 2)
  assert.deepEqual(defaultSubtitleChoice([bitmap], { audioLanguage: '', subtitleLanguage: '' }), subtitlesOff)
  assert.deepEqual(defaultSubtitleChoice([{ ...bitmap, playable: false }], { audioLanguage: '', subtitleLanguage: 'ger' }), subtitlesOff)
  assert.equal(defaultSubtitleChoice([bitmap, { ...bitmap, burn_in: false, track_index: 4 }], { audioLanguage: '', subtitleLanguage: 'ger', subtitleForced: true }).value, 'text')
})

test('episode carry resolves language and forced intent against the new file', () => {
  const choice = { value: 'burn:2', language: 'ger', forced: true }
  assert.equal(carrySubtitleChoice([{ ...bitmap, track_index: 7 }], choice).value, 'burn:7')
  assert.equal(carrySubtitleChoice([{ ...bitmap, burn_in: false }], choice).value, 'text')
  assert.deepEqual(carrySubtitleChoice([text], choice), subtitlesOff)
  assert.deepEqual(carrySubtitleChoice([bitmap], subtitlesOff), subtitlesOff)
})

test('text metadata cannot be borrowed from an earlier bitmap or an ambiguous language', () => {
  assert.equal(subtitleMetadata([bitmap, text], 'eng', 'English'), text)
  assert.equal(subtitleMetadata([bitmap, text], 'ger', 'German'), undefined)
  const forcedText = { ...text, title: 'English signs', forced_track: true }
  assert.equal(subtitleMetadata([bitmap, text, forcedText], 'eng', 'English signs'), forcedText)
  assert.equal(subtitleMetadata([text, forcedText], 'eng', 'Unknown'), undefined)
})

test('manual text identity survives a manifest reload and burn never enables a second layer', () => {
  const first = { value: textSubtitleKey('eng', false, 'English', 0), label: 'English', language: 'eng', forced: false, textIndex: 0 }
  const second = { ...first, value: textSubtitleKey('eng', false, 'Commentary', 1), textIndex: 1 }
  const options = [{ ...subtitlesOff, label: 'Off' }, first, second]
  assert.equal(selectedSubtitleOption(options, second), second)
  assert.equal(selectedSubtitleOption(options, { value: 'text', language: 'eng', forced: false }), first)
  assert.equal(selectedSubtitleOption(options, { value: 'burn:2', language: 'eng', forced: false }), undefined)
  assert.equal(selectedSubtitleOption(options, subtitlesOff)?.textIndex, undefined)
})

test('a downloaded subtitle keeps its LocalMedia URL while a session sidecar resolves against the server', () => {
  const server = (path: string) => `https://media.example${path}`
  assert.equal(directSubtitleSource('/stream/sessions/abc/subtitles/0.vtt', server), 'https://media.example/stream/sessions/abc/subtitles/0.vtt')
  assert.equal(directSubtitleSource('http://127.0.0.1:4000/token/matinee/media/s-f.3.vtt', server), 'http://127.0.0.1:4000/token/matinee/media/s-f.3.vtt')
  assert.equal(directSubtitleSource('matinee-local://files/matinee/media/s-f.3.vtt', server), 'matinee-local://files/matinee/media/s-f.3.vtt')
  assert.equal(directSubtitleSource('https://localhost/_capacitor_file_/data/s-f.3.vtt', server), 'https://localhost/_capacitor_file_/data/s-f.3.vtt')
})
