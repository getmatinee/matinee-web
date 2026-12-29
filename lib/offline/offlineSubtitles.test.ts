// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Offline subtitle files are named after their video, fetched only from the signed-in server and stored track by track with a back-off

import assert from 'node:assert/strict'
import test from 'node:test'

import {
  SubtitlePreparing,
  isWebVTT,
  parseServerSubtitles,
  storeSubtitles,
  subtitleLocalPath,
  subtitleRequestUrl,
  subtitleRetryDelayMs,
  subtitlesWanted,
} from '@/lib/offline/offlineSubtitles'

test('the server list keeps text tracks with an index and a url and tells a missing list from an empty one', () => {
  assert.equal(parseServerSubtitles(undefined), null)
  assert.equal(parseServerSubtitles({ index: 0 }), null)
  assert.deepEqual(parseServerSubtitles([]), [])
  assert.deepEqual(parseServerSubtitles([
    { index: 2, language: 'de', title: 'Deutsch', forced: false, default: true, url: '/api/s/2.vtt' },
    { index: 3, url: '/api/s/3.vtt', forced: 'yes' },
    { index: 2, language: 'fr', url: '/api/s/2b.vtt' },
    { index: -1, url: '/api/s/neg.vtt' },
    { index: 1.5, url: '/api/s/half.vtt' },
    { index: 4 },
    null,
    'srt',
  ]), [
    { index: 2, language: 'de', title: 'Deutsch', forced: false, default: true, url: '/api/s/2.vtt' },
    { index: 3, language: '', title: '', forced: false, default: false, url: '/api/s/3.vtt' },
  ])
})

test('the subtitle file takes the base name of its video', () => {
  assert.equal(subtitleLocalPath('matinee/media/store-file.mp4', 2), 'matinee/media/store-file.2.vtt')
  assert.equal(subtitleLocalPath('matinee/media/store.file.m4v', 0), 'matinee/media/store.file.0.vtt')
  assert.equal(subtitleLocalPath('matinee/media.dir/plain', 1), 'matinee/media.dir/plain.1.vtt')
})

test('subtitle urls resolve against the signed-in server and never leave it', () => {
  const api = 'https://server.test/matinee/api'
  assert.equal(subtitleRequestUrl(api, '/api/media-files/f/subtitles/2.vtt'), 'https://server.test/matinee/api/media-files/f/subtitles/2.vtt')
  assert.equal(subtitleRequestUrl(api + '/', '/media-files/f/subtitles/2.vtt'), 'https://server.test/matinee/api/media-files/f/subtitles/2.vtt')
  assert.equal(subtitleRequestUrl(api, 'https://server.test/matinee/api/s.vtt'), 'https://server.test/matinee/api/s.vtt')
  assert.equal(subtitleRequestUrl(api, 'https://elsewhere.test/api/s.vtt'), null, 'another host would receive the bearer token')
  assert.equal(subtitleRequestUrl(api, 'https://server.test.evil/api/s.vtt'), null)
  assert.equal(subtitleRequestUrl(api, 'media-files/f.vtt'), null)
})

test('only a WebVTT body counts as a subtitle file', () => {
  assert.equal(isWebVTT('WEBVTT\n\n00:00.000 --> 00:01.000\nHi'), true)
  assert.equal(isWebVTT('\uFEFFWEBVTT - title\n'), true)
  assert.equal(isWebVTT('WEBVTT'), true)
  assert.equal(isWebVTT('WEBVTTX\n'), false)
  assert.equal(isWebVTT('<html>502 Bad Gateway</html>'), false)
  assert.equal(isWebVTT({ error: 'Not found' }), false)
})

test('each subtitle lands on its own so one bad track never costs the others', async () => {
  const disk = new Map<string, string>()
  const bodies: Record<string, unknown> = { a: 'WEBVTT\n\nA', b: 'WEBVTT\n\nB' }
  const fetched: string[] = []
  const store = {
    fetchText: async (url: string) => {
      fetched.push(url)
      if (url === 'slow') throw new SubtitlePreparing(20)
      if (!(url in bodies)) throw new Error('503')
      return bodies[url] as string
    },
    write: async (path: string, text: string) => { disk.set(path, text) },
    remove: async (path: string) => { disk.delete(path) },
  }
  const de = { index: 0, language: 'de', title: '', forced: false, default: true, url: 'a' }
  const en = { index: 1, language: 'en', title: 'SDH', forced: false, default: false, url: 'b' }
  const storedDe = { language: 'de', title: '', forced: false, default: true, localPath: 'm/v.0.vtt', sizeBytes: 9 }
  const storedEn = { language: 'en', title: 'SDH', forced: false, default: false, localPath: 'm/v.1.vtt', sizeBytes: 9 }
  assert.deepEqual(await storeSubtitles('m/v.mp4', [], store), { subtitles: [], missing: 0, preparingSeconds: undefined }, 'a video without text subtitles is settled')
  assert.deepEqual(await storeSubtitles('m/v.mp4', [de, en], store), { subtitles: [storedDe, storedEn], missing: 0, preparingSeconds: undefined })

  disk.clear()
  bodies.b = '<html>proxy</html>'
  assert.deepEqual(await storeSubtitles('m/v.mp4', [de, en], store), { subtitles: [storedDe], missing: 1, preparingSeconds: undefined },
    'a track the server cannot deliver leaves the others in place')
  assert.deepEqual([...disk.keys()], ['m/v.0.vtt'])

  fetched.length = 0
  bodies.b = 'WEBVTT\n\nB'
  assert.deepEqual(await storeSubtitles('m/v.mp4', [de, en], store, [storedDe]), { subtitles: [storedDe, storedEn], missing: 0, preparingSeconds: undefined })
  assert.deepEqual(fetched, ['b'], 'a later attempt fetches only the tracks still missing')

  fetched.length = 0
  const relabeled = { ...de, language: 'fr', url: 'a' }
  const result = await storeSubtitles('m/v.mp4', [relabeled], store, [storedDe, storedEn])
  assert.deepEqual(fetched, ['a'], 'a stored file whose track changed its label is fetched again')
  assert.equal(result.subtitles[0].language, 'fr')
  assert.deepEqual([...disk.keys()], ['m/v.0.vtt'], 'a track the server no longer lists loses its file')

  assert.deepEqual(await storeSubtitles('m/v.mp4', [{ ...en, url: 'slow' }, { ...en, index: 2, url: 'gone' }], store), { subtitles: [], missing: 2, preparingSeconds: 20 },
    'a running extraction reports the wait the server asked for')
})

test('subtitle retries back off from ten minutes to a week', () => {
  assert.equal(subtitleRetryDelayMs(1), 10 * 60_000)
  assert.equal(subtitleRetryDelayMs(2), 40 * 60_000)
  assert.equal(subtitleRetryDelayMs(3), 160 * 60_000)
  assert.equal(subtitleRetryDelayMs(20), 7 * 24 * 3_600_000)
  assert.equal(subtitleRetryDelayMs(0), 10 * 60_000)
})

test('subtitles are fetched again only when missing and only after the back-off', () => {
  const now = 1_000_000
  assert.equal(subtitlesWanted({}, now), true, 'a file never asked is wanted')
  assert.equal(subtitlesWanted({ subtitles: [] }, now), false, 'a settled empty list is final')
  assert.equal(subtitlesWanted({ subtitles: [], subtitlesRetryAt: now + 1 }, now), false, 'a partial list waits out its back-off')
  assert.equal(subtitlesWanted({ subtitles: [], subtitlesRetryAt: now }, now), true)
  assert.equal(subtitlesWanted({ subtitlesRetryAt: now + 1 }, now), false, 'a refused file waits out its back-off')
})
