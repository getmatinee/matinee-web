// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Optional real-browser regressions using the project's existing compiler and an external Playwright install
import assert from 'node:assert/strict'
import test from 'node:test'
import { createRequire } from 'node:module'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const browserName = process.env.MATINEE_TEST_BROWSER || 'chromium'

test(`subtitle menus and playback session transitions in ${browserName}`, {
  skip: !process.env.MATINEE_TEST_PLAYWRIGHT || !process.env.MATINEE_TEST_PLAYER_MEDIA,
  timeout: 240_000,
}, async (t) => {
  const root = fileURLToPath(new URL('..', import.meta.url))
  const require = createRequire(import.meta.url)
  const { webpack } = require('next/dist/compiled/webpack/webpack')
  assert.ok(['chromium', 'firefox', 'webkit'].includes(browserName), 'Unsupported MATINEE_TEST_BROWSER')
  const engines = await import(process.env.MATINEE_TEST_PLAYWRIGHT)
  const dir = await mkdtemp(path.join(tmpdir(), 'matinee-player-browser-'))
  let server, browser
  try {
    await new Promise((resolve, reject) => webpack({
      mode: 'development', devtool: false, context: root,
      entry: './scripts/fixtures/player-browser.tsx',
      output: { path: dir, filename: 'player.js' },
      resolve: { extensions: ['.tsx', '.ts', '.js'], alias: { '@': root } },
      module: { rules: [{ test: /\.tsx?$/, exclude: /node_modules/, use: path.join(root, 'scripts/fixtures/player-test-loader.mjs') }] },
      plugins: [new webpack.DefinePlugin({ 'process.env': JSON.stringify({ NODE_ENV: 'development' }) })],
    }, (err, stats) => err || stats.hasErrors() ? reject(err ?? new Error(stats.toString({ all: false, errors: true }))) : resolve()))
    const requests = []
    const streamEvents = []
    const preferences = []
    const previewRequests = []
    const previewTokens = []
    const sharp = require('sharp')
    const pixels = Buffer.alloc(320 * 180 * 3)
    for (let y = 0; y < 180; y++) for (let x = 0; x < 320; x++) {
      const offset = (y * 320 + x) * 3
      pixels[offset] = Math.floor(x / 64) * 24
      pixels[offset + 1] = Math.floor(y / 36) * 24
      pixels[offset + 2] = 48
    }
    const previewSheet = await sharp(pixels, { raw: { width: 320, height: 180, channels: 3 } }).jpeg({ quality: 95 }).toBuffer()
    let count = 0
    let kidsMode = false
    let reportExpiry = null
    let expiredReports = 0
    server = createServer(async (req, res) => {
      const url = new URL(req.url, 'http://localhost')
      res.setHeader('Access-Control-Allow-Origin', '*')
      if (url.pathname === '/') {
        res.setHeader('Content-Type', 'text/html')
        res.end('<div id="root"></div><script src="/player.js"></script>')
        return
      }
      if (/^\/api\/trickplay\/(preview|refresh-preview)\/\d+\.jpg$/.test(url.pathname)) {
        previewRequests.push(url)
        res.setHeader('Content-Type', 'image/jpeg')
        res.setHeader('Cache-Control', 'private, max-age=3600')
        res.end(previewSheet)
        return
      }
      if (url.pathname.startsWith('/api/')) {
        let raw = ''
        for await (const chunk of req) raw += chunk
        const body = raw ? JSON.parse(raw) : {}
        if (url.pathname === '/api/playback/state' && body.stopped) streamEvents.push({ kind: 'stop', ...body })
        let data = {}
        if (url.pathname === '/api/auth/status') {
          data = { needs_setup: false, default_language: 'en', timezone: 'UTC', hour_format: '24' }
        } else if (url.pathname === '/api/me/account') {
          data = { kids_mode_active: kidsMode }
        } else if (url.pathname === '/api/me/preferences') {
          data = { autoplay_next: true, autoplay_countdown_seconds: 1 }
        } else if (url.pathname === '/api/playback/markers/credits-first') {
          data = { outro: { start: 8, end: 12 } }
        } else if (url.pathname === '/api/playback/markers/credits-scene') {
          data = { outro: { start: 0, end: 1.5 } }
        } else if (url.pathname.startsWith('/api/playback/next/')) {
          const fileId = url.pathname.split('/').at(-1)
          const nextId = fileId.endsWith('-first') ? fileId.replace(/-first$/, '-second') : fileId.endsWith('-second') ? fileId.replace(/-second$/, '-third') : null
          data = { next: nextId ? { media_file_id: nextId, series_media_id: 'series', season_number: 2, episode_number: nextId.endsWith('-second') ? 4 : 6, title: nextId } : null }
        } else if (url.pathname.startsWith('/api/playback/prev/')) {
          const fileId = url.pathname.split('/').at(-1)
          const prevId = fileId === 'episode-second' ? 'episode-first' : null
          data = { prev: prevId ? { media_file_id: prevId, series_media_id: 'series', season_number: 2, episode_number: 2, title: prevId } : null }
        } else if (url.pathname.endsWith('/tracks') && req.method === 'GET') {
          const second = url.pathname.includes('/second/')
          data = { audio_tracks: [{ track_index: 1, language: 'eng', default_track: true }, { track_index: 2, language: 'ger' }],
            subtitle_tracks: [{ track_index: second ? 7 : 3, language: 'ger', playable: true, burn_in: true }],
            defaults: { subtitle_language: second ? 'ger' : '' }, series_media_id: url.pathname.includes('/unlinked-') ? 'series-of-file' : 'series' }
          if (url.pathname.includes('/iphone-')) {
            data.subtitle_tracks = [{ track_index: 3, language: 'eng', title: 'English', playable: true }]
            data.defaults = { subtitle_language: 'eng' }
          }
        } else if (url.pathname === '/api/playback/state' && reportExpiry && !body.stopped) {
          expiredReports++
          data = { status: 'expired', reason: reportExpiry }
        } else if (url.pathname === '/api/stream/sessions') {
          requests.push(body)
          streamEvents.push({ kind: 'mint', ...body })
          const encode = body.force_hls || body.subtitle_track_index != null || body.audio_track_index != null || body.media_file_id?.startsWith('hls-')
          data = { url: encode ? '/media/master.m3u8' : `/media/clip.mp4?file=${encodeURIComponent(body.media_file_id)}`, format: encode ? 'hls' : 'mp4', session_id: `session-${++count}`, attempt_id: body.previous_attempt_id ?? `attempt-${count}`, duration: 12 }
          if (body.media_file_id === 'hls-cut') data.damaged_at_seconds = 5
          if (body.media_file_id?.startsWith('iphone-')) data.subtitles = [{ index: 3, language: 'eng', title: 'English', forced: false, url: '/media/english.vtt' }]
        } else if (/^\/api\/playback\/series\/[^/]+\/tracks$/.test(url.pathname)) {
          preferences.push({ series: url.pathname.split('/')[4], ...body })
        } else if (url.pathname.startsWith('/api/playback/state/')) {
          data = { current_time_seconds: 2, duration_seconds: 16 }
        } else if (url.pathname === '/api/trickplay/refresh-preview/manifest') {
          previewTokens.push(url.searchParams.get('token'))
          data = { ready: true, interval: 10, count: 25, width: 64, height: 36, columns: 5, rows: 5,
            url_template: `/api/trickplay/refresh-preview/{index}.jpg?v=${previewTokens.length}` }
        }
        res.setHeader('Content-Type', 'application/json')
        res.end(JSON.stringify(data))
        return
      }
      if (url.pathname === '/media/master.m3u8') {
        res.setHeader('Content-Type', 'application/vnd.apple.mpegurl')
        res.end('#EXTM3U\n#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="audio",NAME="English",LANGUAGE="eng",DEFAULT=YES,AUTOSELECT=YES,URI="index.m3u8"\n#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="audio",NAME="German",LANGUAGE="ger",DEFAULT=NO,AUTOSELECT=YES,URI="index.m3u8"\n#EXT-X-STREAM-INF:BANDWIDTH=1000000,AUDIO="audio"\nindex.m3u8\n')
        return
      }
      if (url.pathname === '/media/english.vtt') {
        res.setHeader('Content-Type', 'text/vtt')
        res.end('WEBVTT\n\n00:00.000 --> 00:12.000\nSubtitle line\n')
        return
      }
      try {
        const media = url.pathname.startsWith('/media/')
        const file = media ? url.pathname === '/media/clip.mp4' ? process.env.MATINEE_TEST_PLAYER_MEDIA : path.join(path.dirname(process.env.MATINEE_TEST_PLAYER_MEDIA), path.basename(url.pathname)) : path.join(dir, path.basename(url.pathname))
        const data = await readFile(file)
        res.setHeader('Content-Type', url.pathname.endsWith('.m3u8') ? 'application/vnd.apple.mpegurl' : url.pathname.endsWith('.ts') ? 'video/mp2t' : media ? 'video/mp4' : 'text/javascript')
        res.setHeader('Accept-Ranges', 'bytes')
        if (req.headers.range) {
          const [, from, to] = /bytes=(\d+)-(\d*)/.exec(req.headers.range)
          const start = Number(from), end = to ? Math.min(Number(to), data.length - 1) : data.length - 1
          res.writeHead(206, { 'Content-Range': `bytes ${start}-${end}/${data.length}`, 'Content-Length': end - start + 1 })
          res.end(data.subarray(start, end + 1))
        } else res.end(data)
      } catch { res.writeHead(404); res.end() }
    })
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
    browser = await engines[browserName].launch({ headless: true,
      ...(browserName === 'chromium' ? { executablePath: process.env.MATINEE_TEST_CHROMIUM, args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required'] } : {}),
    })
    const page = await browser.newPage({ hasTouch: browserName === 'chromium' })
    await page.addInitScript(() => {
      window.mediaActions = {}
      if (!navigator.mediaSession) return
      const register = navigator.mediaSession.setActionHandler.bind(navigator.mediaSession)
      navigator.mediaSession.setActionHandler = (action, handler) => {
        window.mediaActions[action] = handler
        register(action, handler)
      }
    })
    const errors = []
    page.on('pageerror', (error) => errors.push(error.message))
    await page.goto(`http://127.0.0.1:${server.address().port}`)
    await page.waitForFunction(() => Boolean(window.renderPlayer))

    await t.test('preview sheets retain their image while the crop moves and bound image requests', async () => {
      await page.addStyleTag({ content: '.preview-test { width: 160px; display: block; position: relative; overflow: hidden } .preview-test img { position: absolute; max-width: none }' })
      const manifest = { ready: true, interval: 10, count: 28, width: 64, height: 36, columns: 5, rows: 5,
        url_template: '/api/trickplay/preview/{index}.jpg?v=one' }
      await page.evaluate((data) => window.renderPreview(data, 0), manifest)
      const image = page.locator('.preview-test img')
      await image.evaluate((element) => { window.previewImage = element; return element.decode() })
      await page.evaluate((data) => window.renderPreview(data, 60), manifest)
      await page.waitForFunction(() => document.querySelector('.preview-test img')?.style.left === '-100%')
      assert.equal(await image.evaluate((element) => element === window.previewImage), true)
      assert.deepEqual(await image.evaluate((element) => [element.style.width, element.style.height, element.style.left, element.style.top]), ['500%', '500%', '-100%', '-100%'])
      const screenshot = await page.locator('.preview-test').screenshot()
      const { data: pixel } = await sharp(screenshot).extract({ left: 80, top: 45, width: 1, height: 1 }).removeAlpha().raw().toBuffer({ resolveWithObject: true })
      assert.ok(Math.abs(pixel[0] - 24) < 8 && Math.abs(pixel[1] - 24) < 8 && Math.abs(pixel[2] - 48) < 8, `cropped cell color ${pixel}`)
      assert.equal(previewRequests.length, 1)
      const nextSheet = page.waitForResponse((response) => new URL(response.url()).pathname === '/api/trickplay/preview/2.jpg')
      await page.evaluate((data) => window.renderPreview(data, 200), manifest)
      await nextSheet
      await page.evaluate((data) => window.renderPreview(data, 210), manifest)
      assert.equal(previewRequests.length, 2)
      await page.evaluate((data) => window.renderPreview(data, 9999), manifest)
      await page.waitForFunction(() => document.querySelector('.preview-test img')?.style.left === '-200%')
      assert.match(await image.getAttribute('src'), /\/2\.jpg\?v=one&token=/)
      assert.equal(previewRequests.length, 2)
      for (const url of previewRequests) {
        assert.equal(url.searchParams.get('v'), 'one')
        assert.equal(url.searchParams.get('token'), 'stream+token&value')
      }
    })

    await t.test('ready manifests refresh once for a newer playback token and survive a part switch', async () => {
      await page.evaluate(() => window.renderPreviewLoader())
      await page.waitForFunction(() => Boolean(window.loadPreview))
      await page.evaluate(() => window.loadPreview('refresh-preview', 'first-token'))
      await page.waitForFunction(() => document.querySelector('.preview-test img')?.getAttribute('src')?.includes('v=1&token=first-token'))
      await page.evaluate(() => window.loadPreview('refresh-preview', 'first-token'))
      await page.evaluate(() => window.loadPreview('refresh-preview', 'second-token'))
      await page.waitForFunction(() => document.querySelector('.preview-test img')?.getAttribute('src')?.includes('v=2&token=second-token'))
      await page.evaluate(() => { window.stopPreview(); window.loadPreview('refresh-preview', 'second-token') })
      assert.equal(await page.locator('.preview-test img').count(), 1, 'a part switch keeps the previews of the parts already loaded')
      await page.evaluate(() => window.loadPreview('refresh-preview', 'third-token'))
      await page.waitForFunction(() => document.querySelector('.preview-test img')?.getAttribute('src')?.includes('v=3&token=third-token'))
      assert.deepEqual(previewTokens, ['first-token', 'second-token', 'third-token'])
      await page.evaluate(() => window.stopPreview())
    })

    await page.evaluate(() => window.renderTracks({ fileId: 'native', subtitles: [{ track_index: 2, language: 'ger', burn_in: true, forced_track: true }], defaults: { audioLanguage: '', subtitleLanguage: 'ger', subtitleForced: true } }))
    await page.waitForFunction(() => window.tracks?.subtitleTrack === 'burn:2')
    await page.evaluate(() => window.tracks.syncTracksFromNative(window.trackVideo))
    assert.deepEqual(await page.locator('option').allTextContents(), ['Off', 'Deutsch (Forced)'])
    assert.equal(await page.evaluate(() => window.tracks.burnSubtitleIndex), 2)
    await page.getByLabel('hook-subtitles').selectOption('-1')
    assert.equal(await page.evaluate(() => window.tracks.burnSubtitleIndex), null)

    await page.evaluate(() => window.renderTracks({ fileId: 'mixed', audio: [{ track_index: 1, language: 'eng' }, { track_index: 5, language: 'ger' }], subtitles: [{ track_index: 2, language: 'ger', burn_in: true }, { track_index: 3, language: 'eng', title: 'English' }], defaults: { audioLanguage: '', subtitleLanguage: '' } }))
    await page.evaluate(() => {
      window.trackHls = { levels: [{ height: 720 }], audioTracks: [{ lang: 'eng', name: 'English' }, { lang: 'ger', name: 'German' }], subtitleTracks: [{ lang: 'eng', name: 'English' }], subtitleTrack: -1, audioTrack: 0 }
      window.tracks.syncTracksFromHls(window.trackHls)
    })
    await page.waitForFunction(() => window.tracks.subtitleOptions.length === 3)
    await page.evaluate(() => {
      window.tracks.onQualityChange('0')
      window.tracks.onAudioChange('1')
      window.trackHls.levels = [{ height: 1080 }, { height: 720 }]
      window.tracks.syncTracksFromHls(window.trackHls)
    })
    await page.waitForFunction(() => window.tracks.quality === '1')
    assert.equal(await page.evaluate(() => window.tracks.selectedAudioStreamIndex()), 5)
    assert.equal(await page.evaluate(() => window.trackHls.audioTrack), 1)
    assert.deepEqual(await page.locator('option').allTextContents(), ['Off', 'English', 'Deutsch'])
    await page.getByLabel('hook-subtitles').selectOption({ label: 'English' })
    await page.evaluate(() => window.tracks.syncTracksFromHls(window.trackHls))
    assert.equal(await page.evaluate(() => window.trackHls.subtitleTrack), 0)
    await page.getByLabel('hook-subtitles').selectOption('burn:2')
    assert.equal(await page.evaluate(() => window.trackHls.subtitleTrack), -1)
    await page.getByLabel('hook-subtitles').selectOption({ label: 'English' })
    assert.equal(await page.evaluate(() => window.trackHls.subtitleTrack), 0)

    await page.evaluate(() => {
      window.trackHls = null
      window.renderTracks({ fileId: 'native-forced', subtitles: [{ language: 'eng', title: 'English' }, { language: 'eng', title: 'English', forced_track: true }], defaults: { audioLanguage: '', subtitleLanguage: 'eng', subtitleForced: true } })
    })
    await page.waitForFunction(() => window.tracks.burnSubtitleIndex === null)
    await page.evaluate(() => {
      const video = window.trackVideo
      video.addTextTrack('subtitles', 'English', 'eng')
      video.addTextTrack('subtitles', 'English', 'eng')
      window.tracks.syncTracksFromNative(video, [
        { index: 1, language: 'eng', title: 'English', forced: false, url: '' },
        { index: 2, language: 'eng', title: 'English', forced: true, url: '' },
      ])
    })
    await page.waitForFunction(() => window.trackVideo.textTracks[1].mode === 'hidden')
    assert.equal(await page.evaluate(() => window.trackVideo.textTracks[0].mode), 'disabled')

    await page.evaluate(() => window.renderPlayer('first'))
    await page.waitForFunction(() => document.querySelector('video')?.readyState >= 2).catch(async (error) => {
      t.diagnostic(JSON.stringify({ errors, requests, video: await page.evaluate(() => {
        const video = document.querySelector('video')
        return { src: video?.currentSrc, error: video?.error?.message, text: document.body.innerText }
      }) }))
      throw error
    })
    await page.evaluate(() => { const video = document.querySelector('video'); video.pause(); video.currentTime = 8 })
    const choose = async (value) => {
      await page.getByRole('button', { name: 'Playback settings', exact: true }).click()
      await page.getByRole('combobox', { name: /^Subtitles/ }).selectOption(value)
    }
    await choose('burn:3')
    await page.waitForFunction(() => document.querySelector('video')?.readyState >= 2 && document.querySelector('video').currentTime >= 7.8)
    assert.equal(requests.at(-1).subtitle_track_index, 3)
    const samePlayback = requests.at(-1).previous_attempt_id
    assert.ok(samePlayback)
    assert.equal(await page.evaluate(() => document.querySelector('video').paused), true)
    assert.equal(preferences.at(-1).subtitle_language, 'ger')
    const before = requests.length
    await choose('-1')
    await page.waitForFunction(() => document.querySelector('video')?.readyState >= 2 && document.querySelector('video').currentTime >= 7.8)
    assert.equal(requests.length, before + 1)
    assert.equal(requests.at(-1).subtitle_track_index, undefined)
    assert.equal(requests.at(-1).previous_attempt_id, samePlayback)
    assert.equal(await page.evaluate(() => document.querySelector('video').paused), true)

    await page.getByRole('button', { name: 'Playback settings', exact: true }).click()
    await page.getByRole('combobox', { name: /^Audio/ }).selectOption('2')
    await page.waitForFunction(() => document.querySelector('video')?.readyState >= 2)
    assert.equal(requests.at(-1).audio_track_index, 2)
    await choose('burn:3')
    await page.waitForFunction(() => document.querySelector('video')?.readyState >= 2 && document.querySelector('video').currentTime >= 7.8)
    assert.equal(requests.at(-1).audio_track_index, 2)
    await page.getByRole('button', { name: 'Playback settings', exact: true }).click()
    await page.getByRole('combobox', { name: /^Audio/ }).selectOption('0')
    await choose('-1')
    await page.waitForFunction(() => document.querySelector('video')?.readyState >= 2 && document.querySelector('video').currentTime >= 7.8)
    assert.equal(requests.at(-1).audio_track_index, undefined)
    assert.equal(await page.evaluate(() => document.querySelector('video').paused), true)
    await page.evaluate(() => window.renderPlayer('second'))
    await page.waitForFunction(() => document.querySelector('video')?.readyState >= 2 && document.querySelector('video').currentTime < 4)
    assert.equal(requests.at(-1).subtitle_track_index, 7)
    assert.equal(requests.at(-1).previous_attempt_id, undefined)
    assert.ok(requests.filter((r) => r.media_file_id === 'second').every((r) => r.subtitle_track_index !== 3))
    const episodeReady = (fileId) => page.waitForFunction((id) => {
      const video = document.querySelector('video')
      return document.querySelector('h2')?.textContent?.includes(id) && video?.readyState >= 2 && new URL(video.currentSrc).searchParams.get('file') === id
    }, fileId)
    await page.evaluate(() => window.renderPlayer('episode-first'))
    await page.waitForFunction(() => document.querySelector('video')?.readyState >= 2)
    await page.getByRole('button', { name: 'Next episode', exact: true }).waitFor()
    await page.getByRole('button', { name: 'Next episode', exact: true }).click()
    await episodeReady('episode-second')
    assert.ok(await page.evaluate(() => document.querySelector('video').currentTime >= 2 && document.querySelector('video').currentTime < 3), 'manual next resumes the saved viewing position')
    await page.getByRole('button', { name: 'Previous episode', exact: true }).click()
    await episodeReady('episode-first')
    assert.ok(await page.evaluate(() => document.querySelector('video').currentTime >= 2 && document.querySelector('video').currentTime < 3), 'manual previous resumes the saved viewing position')
    await page.getByRole('button', { name: 'Next episode', exact: true }).click()
    await episodeReady('episode-second')
    await page.evaluate(() => {
      const video = document.querySelector('video')
      video.pause()
      video.dispatchEvent(new Event('ended'))
    })
    await episodeReady('episode-third')
    assert.equal(requests.at(-1).media_file_id, 'episode-third')
    assert.ok(await page.evaluate(() => document.querySelector('video').currentTime < 1), 'autoplay starts the next episode at zero')

    for (const action of ['replace', 'reopen']) {
      await t.test(`delayed Next track selection cannot ${action === 'replace' ? 'replace a newer file' : 'survive closing and reopening the player'}`, async () => {
        const firstId = `delayed-${action}-first`
        const secondId = `delayed-${action}-second`
        await page.evaluate((fileId) => window.renderPlayer(fileId), firstId)
        await page.getByRole('button', { name: 'Next episode', exact: true }).waitFor()
        await page.waitForFunction(() => document.querySelector('video')?.readyState >= 2)
        await page.evaluate(() => document.querySelector('video').pause())
        const pending = Promise.withResolvers()
        const pattern = `**/api/media-files/${secondId}/tracks`
        await page.route(pattern, (route) => pending.resolve(route))
        await page.getByRole('button', { name: 'Next episode', exact: true }).click()
        const delayed = await pending.promise
        if (action === 'replace') {
          const started = page.waitForRequest((request) => request.url().endsWith('/api/stream/sessions') && request.postDataJSON()?.media_file_id === 'replacement')
          await page.evaluate(() => window.renderPlayer('replacement'))
          await started
          await page.waitForFunction(() => document.querySelector('video')?.readyState >= 2)
          await page.evaluate(() => document.querySelector('video').pause())
        } else {
          await page.getByRole('button', { name: 'Close player', exact: true }).click()
          await page.locator('video').waitFor({ state: 'detached' })
          const started = page.waitForRequest((request) => request.url().endsWith('/api/stream/sessions') && request.postDataJSON()?.media_file_id === firstId)
          await page.evaluate((fileId) => window.renderPlayer(fileId), firstId)
          await started
          await page.waitForFunction(() => document.querySelector('video')?.readyState >= 2)
          await page.evaluate(() => document.querySelector('video').pause())
        }
        const beforeRelease = requests.length
        const response = page.waitForResponse((response) => response.url().endsWith(`/api/media-files/${secondId}/tracks`))
        await delayed.fulfill({ response: await delayed.fetch() })
        await (await response).finished()
        await page.unroute(pattern)
        await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))))
        assert.equal(requests.length, beforeRelease, 'the obsolete Next request must not start another stream')
        assert.equal(requests.at(-1).media_file_id, action === 'replace' ? 'replacement' : firstId)
        assert.equal(await page.locator('h2').textContent(), 'Subtitle test')
      })
    }

    await t.test('an obsolete switch cannot clear a newer switch to the same episode', async () => {
      await page.evaluate(() => window.renderPlayer('repeated-first'))
      await page.getByRole('button', { name: 'Next episode', exact: true }).waitFor()
      await page.waitForFunction(() => document.querySelector('video')?.readyState >= 2)
      await page.evaluate(() => document.querySelector('video').pause())
      const pending = [Promise.withResolvers(), Promise.withResolvers()]
      let calls = 0
      const pattern = '**/api/media-files/repeated-second/tracks'
      await page.route(pattern, (route) => pending[calls++].resolve(route))
      await page.getByRole('button', { name: 'Next episode', exact: true }).click()
      const first = await pending[0].promise
      // Retry after the API's two-second sharing window sends a separate request
      await page.waitForTimeout(2100)
      await page.getByRole('button', { name: 'Next episode', exact: true }).click()
      const second = await pending[1].promise
      const response = page.waitForResponse((response) => response.url().endsWith('/api/media-files/repeated-second/tracks'))
      await first.fulfill({ response: await first.fetch() })
      await (await response).finished()
      await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))))
      await page.evaluate(() => document.querySelector('video').dispatchEvent(new Event('ended')))
      await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))))
      assert.equal(await page.getByRole('button', { name: 'Play now', exact: true }).count(), 0, 'late ended events must remain blocked while the current switch is pending')
      await second.fulfill({ response: await second.fetch() })
      await page.unroute(pattern)
      await episodeReady('repeated-second')
      assert.equal(requests.at(-1).media_file_id, 'repeated-second')
    })

    await t.test('a stale adjacent lookup cannot change the current file\'s Next episode', async () => {
      const pending = Promise.withResolvers()
      const pattern = '**/api/playback/next/lookup-first'
      await page.route(pattern, (route) => pending.resolve(route))
      await page.evaluate(() => window.renderPlayer('lookup-first'))
      const delayed = await pending.promise
      const current = page.waitForResponse((response) => response.url().endsWith('/api/playback/next/lookup-second'))
      await page.evaluate(() => window.renderPlayer('lookup-second'))
      await (await current).finished()
      await page.getByRole('button', { name: 'Next episode', exact: true }).waitFor()
      await page.waitForFunction(() => document.querySelector('video')?.readyState >= 2)
      await page.evaluate(() => document.querySelector('video').pause())
      const response = page.waitForResponse((response) => response.url().endsWith('/api/playback/next/lookup-first'))
      await delayed.fulfill({ json: { next: { media_file_id: 'episode-stale', series_media_id: 'series', season_number: 1, episode_number: 2, title: 'Stale episode' } } })
      await (await response).finished()
      await page.unroute(pattern)
      await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))))
      await page.getByRole('button', { name: 'Next episode', exact: true }).click()
      await episodeReady('lookup-third')
      assert.equal(requests.at(-1).media_file_id, 'lookup-third')
    })

    await t.test('Cancel autoplay preserves manual Next', async () => {
      await page.reload()
      await page.waitForFunction(() => Boolean(window.renderPlayer))
      const pattern = '**/api/me/preferences'
      await page.route(pattern, (route) => route.fulfill({ json: { autoplay_next: true, autoplay_countdown_seconds: 30 } }))
      const preferencesReady = page.waitForResponse((response) => response.url().endsWith('/api/me/preferences'))
      await page.evaluate(() => window.renderPlayer('cancel-first'))
      await (await preferencesReady).finished()
      await page.unroute(pattern)
      await page.getByRole('button', { name: 'Next episode', exact: true }).waitFor()
      await page.waitForFunction(() => document.querySelector('video')?.readyState >= 2)
      await page.evaluate(() => {
        const video = document.querySelector('video')
        video.pause()
        video.dispatchEvent(new Event('ended'))
      })
      await page.getByText('Up next in 30s', { exact: true }).waitFor()
      await page.getByRole('button', { name: 'Cancel', exact: true }).click()
      assert.equal(await page.getByRole('button', { name: 'Play now', exact: true }).count(), 0)
      await page.getByRole('button', { name: 'Next episode', exact: true }).click({ timeout: 3000 })
      await episodeReady('cancel-second')
      assert.equal(requests.at(-1).media_file_id, 'cancel-second')
    })

    await t.test('a manual track choice is remembered against the series of the file', async () => {
      await page.evaluate(() => window.renderPlayer('unlinked-episode', true, null))
      await page.waitForFunction(() => document.querySelector('video')?.readyState >= 2)
      await page.evaluate(() => document.querySelector('video').pause())
      const remembered = page.waitForRequest((request) => request.method() === 'PUT' && request.url().endsWith('/api/playback/series/series-of-file/tracks'), { timeout: 5000 })
      await page.getByRole('button', { name: 'Playback settings', exact: true }).click()
      await page.getByRole('combobox', { name: /^Audio/ }).selectOption('2')
      await remembered
      assert.deepEqual(preferences.at(-1), { series: 'series-of-file', audio_language: 'ger' })
    })

    const playing = async (fileId) => {
      await page.evaluate((id) => window.renderPlayer(id), fileId)
      await page.waitForFunction((id) => {
        const video = document.querySelector('video')
        return video?.readyState >= 2 && new URL(video.currentSrc).searchParams.get('file') === id
      }, fileId)
      await page.evaluate(() => { const video = document.querySelector('video'); video.currentTime = 0; return video.play() })
    }
    const settingsButton = page.getByRole('button', { name: 'Playback settings', exact: true })
    const controlsShown = () => page.locator('header').evaluate((header) => header.classList.contains('opacity-100'))

    await t.test('Escape dismisses settings before stopping playback and restoring keyboard focus', async () => {
      await page.evaluate(() => window.renderPlayer('before-escape', false))
      await page.locator('video').waitFor({ state: 'detached' })
      await page.evaluate(() => {
        const opener = document.createElement('button')
        opener.id = 'opener'
        document.body.append(opener)
        opener.focus()
      })
      await playing('escape')
      await page.keyboard.press('Shift+Tab')
      assert.equal(await page.getByRole('dialog').evaluate((dialog) => dialog.contains(document.activeElement)), true)
      await settingsButton.click()
      await page.keyboard.press('Escape')
      assert.equal(await settingsButton.getAttribute('aria-expanded'), 'false')
      await page.waitForFunction(() => document.querySelector('video')?.currentTime > 0)
      assert.equal(await page.locator('video').evaluate((video) => video.paused), false)
      const stopped = page.waitForRequest((req) => req.url().endsWith('/api/playback/state') && req.postDataJSON()?.stopped)
      await page.keyboard.press('Escape')
      assert.equal((await stopped).postDataJSON().media_file_id, 'escape')
      await page.locator('video').waitFor({ state: 'detached' })
      await page.waitForFunction(() => document.activeElement?.id === 'opener')
      await page.locator('#opener').evaluate((opener) => opener.remove())
    })

    await t.test('an open settings menu keeps the controls up past the hide delay', async () => {
      await playing('menu-open')
      await settingsButton.click()
      await page.waitForTimeout(3700)
      assert.equal(await settingsButton.getAttribute('aria-expanded'), 'true')
      assert.equal(await controlsShown(), true)
    })

    await t.test('closing the settings menu lets the controls hide again', async () => {
      await page.evaluate(() => { document.querySelector('video').currentTime = 0 })
      await settingsButton.click()
      assert.equal(await settingsButton.getAttribute('aria-expanded'), 'false')
      await page.waitForFunction(() => document.querySelector('header')?.classList.contains('opacity-0'), null, { timeout: 5000 })
    })

    await t.test('dragging the seek bar seeks once, on release', async () => {
      await playing('scrub')
      await page.evaluate(() => document.querySelector('video').pause())
      await page.waitForFunction(() => !document.querySelector('video').seeking)
      await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))))
      await page.evaluate(() => {
        window.seeks = []
        const video = document.querySelector('video')
        video.addEventListener('seeking', () => window.seeks.push(video.currentTime))
      })
      const box = await page.getByRole('slider', { name: 'Seek', exact: true }).boundingBox()
      const y = box.y + box.height / 2
      await page.mouse.move(box.x + box.width * 0.1, y)
      await page.mouse.down()
      await page.mouse.move(box.x + box.width * 0.3, y, { steps: 5 })
      await page.mouse.move(box.x + box.width * 0.5, y, { steps: 5 })
      assert.deepEqual(await page.evaluate(() => window.seeks), [], 'moving the thumb must not seek')
      await page.mouse.up()
      await page.waitForFunction(() => window.seeks.length === 1)
      await page.waitForTimeout(300)
      assert.equal(await page.evaluate(() => window.seeks.length), 1)
      assert.ok(await page.evaluate(() => document.querySelector('video').currentTime > 3), 'the release position is where playback continues')
    })

    const openedFor = (fileId) => requests.filter((request) => request.media_file_id === fileId).length
    const pictureShown = async (fileId) => {
      const opened = Date.now() + 15_000
      while (openedFor(fileId) === 0 && Date.now() < opened) await page.waitForTimeout(50)
      await page.waitForFunction(() => document.querySelector('video')?.readyState >= 3 && !document.querySelector('video').paused)
    }

    await t.test('the spinner shows while the track list still loads', async () => {
      const pending = Promise.withResolvers()
      await page.route('**/api/media-files/slow-tracks/tracks', (route) => pending.resolve(route))
      await page.evaluate(() => window.renderPlayer('slow-tracks', true, null))
      const held = await pending.promise
      assert.equal(openedFor('slow-tracks'), 0)
      await page.locator('.animate-spin').waitFor({ state: 'attached', timeout: 2000 })
      await held.continue()
      await pictureShown('slow-tracks')
      await page.locator('.animate-spin').waitFor({ state: 'detached' })
    })

    await t.test('player shortcuts keep working after a click on the seek bar', async () => {
      await playing('seek-focus')
      const seekBar = page.getByRole('slider', { name: 'Seek', exact: true })
      await seekBar.click()
      assert.equal(await seekBar.evaluate((bar) => bar === document.activeElement), true)
      await page.keyboard.press('Space')
      await page.waitForFunction(() => document.querySelector('video').paused)
      const at = await page.locator('video').evaluate((video) => video.currentTime)
      await page.keyboard.press('ArrowLeft')
      await page.waitForFunction((from) => document.querySelector('video').currentTime < Math.max(1, from - 5), at)
      await page.keyboard.press('m')
      await page.waitForFunction(() => document.querySelector('video').muted)
      await page.keyboard.press('m')
    })

    await t.test('a key pressed with Ctrl is left to the browser', async () => {
      await playing('ctrl-keys')
      for (const key of ['Control+f', 'Control+m']) await page.keyboard.press(key)
      await page.waitForTimeout(300)
      assert.deepEqual(await page.evaluate(() => [document.fullscreenElement !== null, document.querySelector('video').muted]), [false, false])
    })

    await t.test('the space bar toggles playback after a click on a button and presses one reached by keyboard', async () => {
      await playing('space-bar')
      const mute = page.getByRole('button', { name: /^(Mute|Unmute)$/ })
      const muted = () => page.locator('video').evaluate((video) => video.muted)
      const paused = () => page.locator('video').evaluate((video) => video.paused)
      await mute.click()
      assert.deepEqual([await muted(), await paused()], [true, false])
      await page.keyboard.press('Space')
      await page.waitForFunction(() => document.querySelector('video').paused, null, { timeout: 3000 })
      assert.equal(await muted(), true)
      await page.keyboard.press('Tab')
      await page.keyboard.press('Shift+Tab')
      assert.equal(await mute.evaluate((button) => button === document.activeElement), true)
      await page.keyboard.press('Space')
      assert.deepEqual([await muted(), await paused()], [false, true])
    })

    await t.test('a master playlist that fails opens a new session', async () => {
      let failures = 2
      const fail = (route) => failures-- > 0 ? route.fulfill({ status: 500 }) : route.continue()
      await page.route('**/media/master.m3u8', fail)
      try {
        await page.evaluate(() => window.renderPlayer('hls-master', true, null))
        await pictureShown('hls-master')
        assert.equal(openedFor('hls-master'), 2)
        assert.equal(await page.getByRole('alert').count(), 0)
      } finally {
        await page.unroute('**/media/master.m3u8', fail)
      }
    })

    await t.test('a segment refused with a reason shows it at once, and Retry starts again', async () => {
      const refuse = (route) => route.fulfill({ status: 404, json: { error: 'gone', code: 'detailCommon.fileMissing' } })
      await page.route('**/media/index*.ts', refuse)
      try {
        await page.evaluate(() => window.renderPlayer('hls-refused', true, null))
        const alert = page.getByRole('alert')
        await alert.waitFor({ timeout: 5000 })
        assert.match(await alert.innerText(), /cannot find this file/)
        assert.equal(openedFor('hls-refused'), 1)
        await page.unroute('**/media/index*.ts', refuse)
        await alert.getByRole('button', { name: 'Retry', exact: true }).click()
        await alert.waitFor({ state: 'detached' })
        await pictureShown('hls-refused')
        assert.equal(await alert.count(), 0)
        assert.equal(openedFor('hls-refused'), 2)
      } finally {
        await page.unroute('**/media/index*.ts', refuse)
      }
    })

    await t.test('a file that is cut off plays up to the damage, says where it ends and starts ahead of it on Retry', async () => {
      const refuse = (route) => route.fulfill({ status: 422, json: { error: 'The file is damaged', code: 'player.fileDamaged', at_seconds: 8 } })
      await page.route(/\/media\/index[45]\.ts/, refuse)
      try {
        await page.evaluate(() => window.renderPlayer('hls-damaged', true, null))
        await pictureShown('hls-damaged')
        await page.evaluate(() => {
          const video = document.querySelector('video')
          window.playedTo = 0
          video.addEventListener('timeupdate', () => { window.playedTo = Math.max(window.playedTo, video.currentTime) })
        })
        const alert = page.getByRole('alert')
        await alert.waitFor({ timeout: 15_000 })
        assert.match(await alert.innerText(), /damaged or incomplete and ends at 0:08/)
        assert.ok(await page.evaluate(() => window.playedTo) > 7, 'what was loaded ahead of the damage still plays')
        assert.equal(openedFor('hls-damaged'), 1)
        await alert.getByRole('button', { name: 'Retry', exact: true }).click()
        await pictureShown('hls-damaged')
        assert.equal(openedFor('hls-damaged'), 2)
        assert.ok(await page.evaluate(() => document.querySelector('video').currentTime) < 4)
      } finally {
        await page.unroute(/\/media\/index[45]\.ts/, refuse)
      }
    })

    await t.test('a start inside a damage the server already knows asks for no segment', async () => {
      let segments = 0
      const count = (route) => { if (openedFor('hls-cut')) segments++; return route.continue() }
      await page.route('**/media/index*.ts', count)
      try {
        await page.evaluate(() => window.renderPlayer('hls-cut', true, null))
        await page.getByRole('alert').filter({ hasText: 'ends at 0:05' }).waitFor({ timeout: 5000 })
        await page.waitForTimeout(1500)
        assert.deepEqual([openedFor('hls-cut'), segments], [1, 0])
      } finally {
        await page.unroute('**/media/index*.ts', count)
      }
    })

    await t.test('a storage that stays offline is asked again and named at the end', async () => {
      const refuse = (route) => route.fulfill({ status: 503, json: { error: 'offline', code: 'player.storageOffline' } })
      await page.route('**/media/index*.ts', refuse)
      try {
        await page.evaluate(() => window.renderPlayer('hls-offline', true, null))
        await page.getByRole('alert').filter({ hasText: 'The storage that holds this file' }).waitFor({ timeout: 60_000 })
        assert.ok(openedFor('hls-offline') > 2, `${openedFor('hls-offline')} sessions opened`)
      } finally {
        await page.unroute('**/media/index*.ts', refuse)
      }
    })

    await t.test('a stall after the picture played reloads within the same session', async () => {
      const asked = []
      const hold = (route) => {
        asked.push(Date.now())
        if (asked.length > 1) void route.continue()
      }
      await page.route('**/media/index5.ts', hold)
      try {
        await page.evaluate(() => window.renderPlayer('hls-stall', true, null))
        await pictureShown('hls-stall')
        await page.waitForFunction(() => {
          const video = document.querySelector('video')
          return video.buffered.length > 0 && video.buffered.end(0) > 9
        })
        await page.evaluate(() => { document.querySelector('video').currentTime = 9 })
        await page.locator('.animate-spin').waitFor({ state: 'attached' })
        const stalledAt = Date.now()
        await page.waitForFunction(() => document.querySelector('video').currentTime > 10.5, null, { timeout: 30_000 })
        const reloaded = asked[1] - stalledAt
        assert.ok(reloaded > 15_000 && reloaded < 25_000, `reloaded after ${reloaded} ms`)
        assert.equal(openedFor('hls-stall'), 1)
      } finally {
        await page.unroute('**/media/index5.ts', hold)
      }
    })

    await t.test('a closed pending start releases its stream before the next title starts', async () => {
      let release
      let started
      const held = new Promise((resolve) => { release = resolve })
      const seen = new Promise((resolve) => { started = resolve })
      const intercept = async (route) => {
        if (route.request().postDataJSON()?.media_file_id === 'pending-first') {
          started()
          await held
        }
        await route.continue()
      }
      await page.route('**/api/stream/sessions', intercept)
      try {
        await page.evaluate(() => window.renderPlayer('pending-first', true, null))
        await seen
        await page.evaluate(() => window.renderPlayer('pending-first', false, null))
        await page.waitForFunction(() => !document.querySelector('video'))
        await page.evaluate(() => window.renderPlayer('pending-second', true, null))
        await page.waitForTimeout(100)
        assert.equal(requests.some((request) => request.media_file_id === 'pending-second'), false)
        release()
        await page.waitForFunction(() => document.querySelector('video')?.readyState >= 2 && document.querySelector('video').currentSrc.includes('pending-second'))
        const retired = streamEvents.findIndex((event) => event.kind === 'stop' && event.media_file_id === 'pending-first')
        const next = streamEvents.findIndex((event) => event.kind === 'mint' && event.media_file_id === 'pending-second')
        assert.ok(retired >= 0 && next > retired, JSON.stringify(streamEvents.slice(-5)))
        assert.equal(streamEvents[retired].current_time_seconds, 2)
        assert.ok(streamEvents[retired].attempt_id)
      } finally {
        release()
        await page.unroute('**/api/stream/sessions', intercept)
      }
    })

    for (const reason of ['ended', 'superseded', 'stopped', 'paused']) await t.test(`direct video stops on ${reason} without a false pause notice`, async () => {
      reportExpiry = reason
      const previousReports = expiredReports
      await page.evaluate((name) => window.renderPlayer(`expired-${name}`, true, null), reason)
      await page.waitForResponse((response) => new URL(response.url()).pathname === '/api/playback/state')
      await page.waitForFunction(() => document.querySelector('video')?.readyState >= 2 && document.querySelector('video').paused)
      await page.waitForTimeout(200)
      assert.ok(expiredReports > previousReports)
      assert.equal(await page.locator('video').evaluate((video) => video.paused), true)
      assert.equal(await page.getByText('Playback session ended after a long pause', { exact: true }).count(), reason === 'paused' ? 1 : 0)
      assert.equal(await page.getByText('Playback was stopped by an administrator', { exact: true }).count(), reason === 'stopped' ? 1 : 0)
      reportExpiry = null
      const before = requests.length
      await page.getByRole('button', { name: 'Play', exact: true }).click()
      await page.waitForFunction(() => !document.querySelector('video').paused)
      assert.ok(requests.length > before)
      assert.equal(requests.at(-1).previous_attempt_id, undefined)
    })

    await t.test('Kids mode offers no switch the server would refuse', async () => {
      await page.evaluate(() => {
        localStorage.setItem('token', `eyJhbGciOiJub25lIn0.${btoa(JSON.stringify({ exp: 4102444800 })).replace(/=+$/, '')}.test`)
        localStorage.setItem('user', JSON.stringify({ id: 'kid', username: 'kid', is_admin: false }))
      })
      const shown = {}
      for (kidsMode of [false, true]) {
        await page.reload()
        await page.waitForFunction(() => Boolean(window.renderPlayer))
        await playing(`switches-${kidsMode}`)
        await settingsButton.click()
        await page.getByRole('combobox', { name: /^Audio/ }).waitFor()
        shown[kidsMode] = await page.getByRole('switch').count()
      }
      assert.deepEqual(shown, { false: 2, true: 0 })
    })

    await t.test('locked controls leave the keyboard only the padlock', async () => {
      await page.reload()
      await page.waitForFunction(() => Boolean(window.renderPlayer))
      await playing('locked')
      await page.getByRole('button', { name: 'Lock controls', exact: true }).click()
      const unlock = page.locator('[data-player-unlock]')
      assert.ok((await unlock.textContent()).includes(await unlock.getAttribute('aria-label')), 'the instruction belongs to the hold target')
      const close = page.getByRole('button', { name: 'Close player', exact: true })
      assert.equal(await close.evaluate((button) => Boolean(button.closest('[inert]'))), true)
      assert.equal(await settingsButton.evaluate((button) => Boolean(button.closest('[inert]'))), true)
      for (let i = 0; i < 4; i++) {
        await page.keyboard.press('Tab')
        assert.equal(await page.evaluate(() => document.activeElement?.hasAttribute('data-player-unlock')), true)
      }
      await page.keyboard.press('Enter')
      assert.equal(await page.locator('video').count(), 1)
      await page.keyboard.down('Enter')
      await page.waitForTimeout(1800)
      await page.keyboard.up('Enter')
      await page.waitForFunction(() => !document.querySelector('header')?.hasAttribute('inert'))
      assert.equal(await close.evaluate((button) => Boolean(button.closest('[inert]'))), false)
    })

    await page.addStyleTag({ content: '[data-player-unlock], button[aria-label="Close player"] { position: fixed; right: 24px; top: 24px; z-index: 40 } .grid { display: grid } .col-start-1 { grid-column-start: 1 } .row-start-1 { grid-row-start: 1 } .invisible { visibility: hidden }' })
    const unlock = page.locator('[data-player-unlock]')
    const assertLocked = async () => {
      assert.equal(await page.locator('header[inert]').count(), 1)
      assert.equal(await unlock.count(), 1)
      assert.equal(await page.locator('video').count(), 1)
    }
    const lockedPlayer = async (fileId) => {
      await page.evaluate((id) => window.renderPlayer(id, false), fileId)
      await page.waitForFunction(() => !document.querySelector('video'))
      await playing(fileId)
      await page.getByRole('button', { name: 'Lock controls', exact: true }).click()
      await assertLocked()
    }
    const touch = browserName === 'chromium' ? await page.context().newCDPSession(page) : null
    const startTouch = async (point) => {
      const box = await unlock.boundingBox()
      const position = point ?? { x: box.x + box.width / 2, y: box.y + box.height / 2 }
      await page.evaluate(() => document.addEventListener('pointerdown', (event) => { window.unlockPointerId = event.pointerId }, { once: true, capture: true }))
      await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ id: 1, ...position }] })
      return box
    }
    const endTouch = () => touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })

    await t.test('the padlock stays visible while held past its fade timer', async () => {
      const styles = await page.addStyleTag({ content: '.opacity-0 { opacity: 0 } .opacity-100 { opacity: 1 } .pointer-events-none { pointer-events: none }' })
      try {
        await lockedPlayer('hold-past-fade')
        if (touch) await startTouch()
        else { await unlock.focus(); await page.keyboard.down('Enter') }
        await page.waitForTimeout(3400)
        await assertLocked()
        assert.equal(await unlock.getAttribute('aria-label'), 'Release to unlock')
        assert.deepEqual(await unlock.evaluate((button) => {
          const hint = getComputedStyle(button.parentElement)
          return { opacity: hint.opacity, pointerEvents: hint.pointerEvents }
        }), { opacity: '1', pointerEvents: 'auto' })
        if (touch) await endTouch()
        else await page.keyboard.up('Enter')
        await page.waitForFunction(() => !document.querySelector('[data-player-unlock]'))
        assert.equal(await page.locator('video').count(), 1)
      } finally {
        await styles.evaluate((element) => element.remove())
      }
    })

    await t.test('a completed touch hold unlocks on release without closing the movie beneath it', { skip: !touch }, async () => {
      await lockedPlayer('touch-release')
      const close = await page.getByRole('button', { name: 'Close player', exact: true }).boundingBox()
      await startTouch({ x: close.x + close.width / 2, y: close.y + close.height / 2 })
      await page.waitForTimeout(1700)
      await assertLocked()
      assert.equal(await unlock.getAttribute('aria-label'), 'Release to unlock')
      await endTouch()
      await page.waitForFunction(() => !document.querySelector('[data-player-unlock]'))
      await page.waitForTimeout(150)
      assert.equal(await page.locator('video').count(), 1, 'the release must not click Close player')
      assert.equal(await page.locator('header[inert]').count(), 0)
    })

    await t.test('holding the instruction tolerates a small drift outside its edge', { skip: !touch }, async () => {
      await lockedPlayer('touch-drift')
      const box = await startTouch()
      await touch.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ id: 1, x: box.x - 12, y: box.y + box.height / 2 }] })
      await page.waitForTimeout(1700)
      await assertLocked()
      assert.deepEqual(await unlock.boundingBox(), box, 'the release cue keeps the hold target stable')
      await touch.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ id: 1, x: box.x - 11, y: box.y + box.height / 2 }] })
      await endTouch()
      await page.waitForFunction(() => !document.querySelector('[data-player-unlock]'))
      assert.equal(await page.locator('video').count(), 1)
    })

    for (const interruption of ['early release', 'pointer cancellation', 'lost capture', 'far outside']) {
      await t.test(`a touch hold stays locked after ${interruption}`, { skip: !touch }, async () => {
        await lockedPlayer(`touch-${interruption}`)
        const box = await startTouch()
        await page.waitForTimeout(150)
        if (interruption === 'early release') await endTouch()
        else if (interruption === 'pointer cancellation') await touch.send('Input.dispatchTouchEvent', { type: 'touchCancel', touchPoints: [] })
        else if (interruption === 'lost capture') {
          await touch.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ id: 1, x: box.x + box.width / 2 + 1, y: box.y + box.height / 2 }] })
          await unlock.evaluate((button) => button.releasePointerCapture(window.unlockPointerId))
          await touch.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ id: 1, x: box.x + 10, y: box.y + 10 }] })
        } else await touch.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ id: 1, x: box.x - 40, y: box.y + box.height / 2 }] })
        await page.waitForTimeout(1600)
        if (interruption === 'lost capture' || interruption === 'far outside') await endTouch()
        await assertLocked()
      })
    }

    await t.test('another finger cannot cancel the owning touch hold', { skip: !touch }, async () => {
      await lockedPlayer('touch-second-pointer')
      await startTouch()
      await page.waitForTimeout(800)
      for (const event of ['pointerdown', 'pointerup', 'pointercancel', 'lostpointercapture']) {
        await unlock.dispatchEvent(event, { pointerId: 99, pointerType: 'touch', isPrimary: false, button: 0 })
      }
      await page.waitForTimeout(900)
      await assertLocked()
      await endTouch()
      await page.waitForFunction(() => !document.querySelector('[data-player-unlock]'))
      assert.equal(await page.locator('video').count(), 1)
    })

    for (const interruption of ['window blur', 'document hidden']) {
      await t.test(`backgrounding through ${interruption} cancels the hold and preserves the lock on return`, async () => {
        await lockedPlayer(`background-${interruption}`)
        if (touch) await startTouch()
        else { await unlock.focus(); await page.keyboard.down('Enter') }
        await page.waitForTimeout(150)
        await page.evaluate((kind) => {
          if (kind === 'window blur') window.dispatchEvent(new Event('blur'))
          else {
            Object.defineProperty(document, 'hidden', { configurable: true, value: true })
            Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'hidden' })
            document.dispatchEvent(new Event('visibilitychange'))
          }
        }, interruption)
        await page.waitForTimeout(1600)
        if (touch) await endTouch()
        else await page.keyboard.up('Enter')
        await page.evaluate(() => {
          delete document.hidden
          delete document.visibilityState
          document.dispatchEvent(new Event('visibilitychange'))
          window.dispatchEvent(new Event('focus'))
        })
        await assertLocked()
        await page.keyboard.press('Escape')
        await assertLocked()
      })
    }

    await t.test('moving keyboard focus cancels an unfinished hold', async () => {
      await lockedPlayer('keyboard-blur')
      await unlock.focus()
      await page.keyboard.down('Enter')
      await page.waitForTimeout(150)
      await unlock.evaluate((button) => button.blur())
      await page.waitForTimeout(1600)
      await page.keyboard.up('Enter')
      await assertLocked()
    })

    await t.test('a secondary mouse button cannot unlock the controls', async () => {
      await lockedPlayer('secondary-button')
      const box = await unlock.boundingBox()
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
      await page.mouse.down({ button: 'right' })
      await page.waitForTimeout(1700)
      await page.mouse.up({ button: 'right' })
      await assertLocked()
    })

    await t.test('locked media-session transport leaves playback and the current episode alone', async () => {
      await lockedPlayer('episode-second')
      const actions = ['play', 'pause', 'seekto', 'seekbackward', 'seekforward', 'nexttrack', 'previoustrack']
      await page.waitForFunction((names) => names.every((name) => typeof window.mediaActions[name] === 'function'), actions)
      await page.evaluate(() => window.mediaActions.pause({ action: 'pause' }))
      assert.equal(await page.locator('video').evaluate((video) => video.paused), false)
      await page.evaluate(() => { const video = document.querySelector('video'); video.pause(); video.currentTime = 4 })
      await page.waitForFunction(() => !document.querySelector('video').seeking)
      const before = await page.locator('video').evaluate((video) => ({ time: video.currentTime, src: video.currentSrc }))
      const previousMints = requests.length
      for (const action of actions) {
        await page.evaluate((name) => window.mediaActions[name]({ action: name, seekTime: 8 }), action)
        await page.waitForTimeout(100)
        assert.deepEqual(await page.locator('video').evaluate((video) => ({ time: video.currentTime, src: video.currentSrc })), before, action)
        assert.equal(await page.locator('video').evaluate((video) => video.paused), true, action)
      }
      assert.equal(requests.length, previousMints)
      await assertLocked()
    })

    await t.test('repeated media-session Play and Pause keep their requested state after unlocking', async () => {
      await unlock.focus()
      await page.keyboard.down('Enter')
      await page.waitForTimeout(1700)
      await page.keyboard.up('Enter')
      await page.waitForFunction(() => !document.querySelector('[data-player-unlock]'))
      for (const action of ['pause', 'pause', 'play', 'play', 'pause', 'pause']) {
        await page.evaluate((name) => window.mediaActions[name]({ action: name }), action)
        await page.waitForFunction((paused) => document.querySelector('video').paused === paused, action === 'pause')
      }
    })
    const readyAt = (id, seconds) => page.waitForFunction(({ id, seconds }) => {
      const video = document.querySelector('video')
      return video?.readyState >= 2 && video.currentSrc.includes('file=' + id) && Math.abs(video.currentTime - seconds) < 0.5
    }, { id, seconds })
    await t.test('seeking into another movie part keeps a paused player paused', async () => {
      await page.evaluate(() => window.renderPlayer('part-a', true, null, [{ id: 'part-a', durationSeconds: 12 }, { id: 'part-b', durationSeconds: 12 }]))
      await readyAt('part-a', 2)
      await page.evaluate(() => {
        document.querySelector('video').pause()
        window.mediaActions.seekto({ action: 'seekto', seekTime: 16 })
      })
      await readyAt('part-b', 4)
      assert.equal(await page.locator('video').evaluate((video) => video.paused), true)
    })
    await t.test('skipping early credits completes the outgoing episode', async () => {
      await page.evaluate(() => window.renderPlayer('credits-first'))
      await readyAt('credits-first', 2)
      await page.getByRole('button', { name: 'Next episode', exact: true }).waitFor()
      await page.locator('video').evaluate((video) => { video.pause(); video.currentTime = 8.5 })
      await page.getByRole('button', { name: 'Skip outro', exact: true }).click()
      await episodeReady('credits-second')
      const stopped = streamEvents.findLast((event) => event.kind === 'stop' && event.media_file_id === 'credits-first')
      assert.equal(stopped.current_time_seconds, 12)
      assert.equal(stopped.watched, true)
    })
    await t.test('skipping the credits keeps a scene that follows them', async () => {
      await page.evaluate(() => window.renderPlayer('credits-scene', true, null))
      await readyAt('credits-scene', 2)
      await page.locator('video').evaluate((video) => { video.pause(); video.currentTime = 0.5 })
      await page.getByRole('button', { name: 'Skip outro', exact: true }).click()
      await page.waitForFunction(() => document.querySelector('video').currentTime > 1)
      assert.ok(Math.abs(await page.locator('video').evaluate((video) => video.currentTime) - 1.5) < 0.3)
    })
    await t.test('a direct failure preserves pause and position and repeated failure requests HLS', async () => {
      await page.evaluate(() => window.renderPlayer('direct-recovery'))
      await readyAt('direct-recovery', 2)
      await page.locator('video').evaluate((video) => { video.pause(); video.currentTime = 8 })
      await readyAt('direct-recovery', 8)
      const fail = async () => {
        const opened = page.waitForResponse((response) => response.url().endsWith('/api/stream/sessions') && response.request().method() === 'POST')
        await page.locator('video').evaluate((video) => video.dispatchEvent(new Event('error')))
        await opened
      }
      await fail()
      await readyAt('direct-recovery', 8)
      assert.equal(await page.locator('video').evaluate((video) => video.paused), true)
      assert.equal(requests.at(-1).force_hls, undefined)
      await fail()
      assert.equal(requests.at(-1).force_hls, true)
      await page.waitForFunction(() => {
        const video = document.querySelector('video')
        return video?.readyState >= 2 && video.paused && Math.abs(video.currentTime - 8) < 0.5
      })
    })
    assert.deepEqual(errors, [])
    await t.test('an iPhone fills the screen with the video and keeps its subtitles across episodes', async () => {
      const phone = await browser.newPage({ viewport: { width: 390, height: 664 } })
      phone.on('pageerror', (error) => errors.push(error.message))
      // Safari on the iPhone has no fullscreen for the page and reports the one of the video as a presentation mode
      await phone.addInitScript(() => {
        for (const name of ['exitFullscreen', 'webkitExitFullscreen', 'webkitCancelFullScreen', 'mozCancelFullScreen']) delete Document.prototype[name]
        const video = HTMLVideoElement.prototype
        Object.defineProperty(video, 'webkitSupportsFullscreen', { configurable: true, get() { return this.readyState > 0 } })
        video.webkitPresentationMode = 'inline'
        window.present = (element, mode) => {
          element.webkitPresentationMode = mode
          element.dispatchEvent(new Event('webkitpresentationmodechanged'))
        }
        video.webkitEnterFullscreen = function () { window.present(this, 'fullscreen') }
      })
      await phone.goto(`http://127.0.0.1:${server.address().port}`)
      await phone.waitForFunction(() => Boolean(window.renderPlayer))
      await phone.evaluate(() => window.renderPlayer('iphone-first'))
      const subtitleMode = (file, mode) => phone.waitForFunction(({ file, mode }) => {
        const video = document.querySelector('video')
        return video?.currentSrc.includes('file=' + file) && video.readyState >= 2 && video.textTracks.length === 1 && video.textTracks[0].mode === mode
      }, { file, mode }, { timeout: 10_000 })
      await subtitleMode('iphone-first', 'hidden')
      await phone.getByRole('button', { name: 'Fullscreen', exact: true }).click({ timeout: 5_000 })
      assert.equal(await phone.locator('video').evaluate((video) => video.webkitPresentationMode), 'fullscreen')
      await subtitleMode('iphone-first', 'showing')
      await phone.getByRole('button', { name: 'Next episode', exact: true }).click()
      await subtitleMode('iphone-second', 'showing')
      await phone.evaluate(() => window.present(document.querySelector('video'), 'inline'))
      await subtitleMode('iphone-second', 'hidden')
      await phone.close()
    })
    assert.deepEqual(errors, [])
  } finally {
    await browser?.close()
    if (server) await new Promise((resolve) => server.close(resolve))
    await rm(dir, { recursive: true, force: true })
  }
})
