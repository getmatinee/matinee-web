// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Tests for stored /tracks answers and offline subtitles

import assert from 'node:assert/strict'
import test from 'node:test'
import { downloadedPlaybackTracks, parseMediaFileTracks } from '@/lib/mediaFileTracks'
import { defaultSubtitleChoice } from '@/lib/playerSubtitles'

test('a stored track list keeps the defaults the server resolved for the account', () => {
  const tracks = parseMediaFileTracks({
    audio_tracks: [{ track_index: 1, language: 'eng' }],
    subtitle_tracks: [{ track_index: 3, language: 'ger', forced_track: true }],
    defaults: { audio_language: 'eng', subtitle_language: 'ger', subtitle_forced: true },
    series_media_id: 'series',
  })
  assert.deepEqual(tracks.defaults, { audioLanguage: 'eng', subtitleLanguage: 'ger', subtitleForced: true })
  assert.equal(tracks.seriesIdOfFile, 'series')
  assert.equal(tracks.subtitleTracks.length, 1)
})

test('a missing or partial response reads as no tracks and no defaults', () => {
  assert.deepEqual(parseMediaFileTracks(undefined), {
    audioTracks: [], subtitleTracks: [], defaults: { audioLanguage: '', subtitleLanguage: '', subtitleForced: false }, seriesIdOfFile: '',
    chapters: [], subtitleOffsetMs: 0,
  })
})

test('a download keeps the chapters and the subtitle offset of the answer it stored', () => {
  const tracks = parseMediaFileTracks({ chapters: [{ start: 0, end: 30, title: 'Opening' }], subtitle_offset_ms: -750 })
  assert.deepEqual(tracks.chapters, [{ start: 0, end: 30, title: 'Opening' }])
  assert.equal(tracks.subtitleOffsetMs, -750)
  assert.equal(parseMediaFileTracks({ subtitle_offset_ms: 'soon' }).subtitleOffsetMs, 0)
})

const stored = {
  audio_tracks: [{ track_index: 1, language: 'eng', default_track: true }],
  subtitle_tracks: [
    { track_index: 3, language: 'ger', burn_in: true, playable: true },
    { track_index: 4, language: 'eng', title: 'English', playable: true },
  ],
  defaults: { audio_language: 'eng', subtitle_language: 'ger' },
}

test('a local playback offers the subtitle files on the device and never a burn-in track of the source', () => {
  const tracks = downloadedPlaybackTracks(stored, [
    { language: 'eng', title: 'English', forced: false, default: false, localPath: 'matinee/media/s-f.4.vtt' },
    { language: 'fre', title: 'Francais', forced: true, default: true, localPath: 'matinee/media/s-f.5.vtt' },
  ])
  assert.deepEqual(tracks.subtitleTracks.map((track) => [track.language, track.forced_track, track.burn_in ?? false]), [['eng', false, false], ['fre', true, false]])
  assert.equal(tracks.audioTracks.length, 1)
  assert.deepEqual(tracks.defaults, { audioLanguage: 'eng', subtitleLanguage: 'ger', subtitleForced: false })
})

test('a subtitle whose file was not fetched yet is not offered', () => {
  const tracks = downloadedPlaybackTracks(stored, [{ language: 'eng', title: 'English', forced: false, default: false }])
  assert.deepEqual(tracks.subtitleTracks, [])
  assert.deepEqual(downloadedPlaybackTracks(undefined, undefined).subtitleTracks, [])
})

test('the preferred language picks a downloaded text subtitle, and a language with only a bitmap stays off', () => {
  const files = [
    { language: 'eng', title: 'English', forced: false, default: false, localPath: 'matinee/media/s-f.4.vtt' },
    { language: 'eng', title: 'Forced', forced: true, default: false, localPath: 'matinee/media/s-f.6.vtt' },
  ]
  const tracks = downloadedPlaybackTracks(stored, files)
  assert.deepEqual(defaultSubtitleChoice(tracks.subtitleTracks, { audioLanguage: '', subtitleLanguage: 'eng' }), { value: 'text', language: 'eng', forced: false })
  assert.deepEqual(defaultSubtitleChoice(tracks.subtitleTracks, { audioLanguage: '', subtitleLanguage: 'eng', subtitleForced: true }), { value: 'text', language: 'eng', forced: true })
  assert.equal(defaultSubtitleChoice(tracks.subtitleTracks, tracks.defaults).value, '-1')
  assert.equal(defaultSubtitleChoice(parseMediaFileTracks(stored).subtitleTracks, tracks.defaults).value, 'burn:3')
})
