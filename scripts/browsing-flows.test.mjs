// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Browser regressions for library visits, music artist returns and player overlay focus

import assert from 'node:assert/strict'
import test from 'node:test'

const web = process.env.MATINEE_TEST_WEB_URL
const playwright = process.env.MATINEE_TEST_PLAYWRIGHT
const browserName = process.env.MATINEE_TEST_BROWSER || 'chromium'
const user = { id: '12345678-1234-4234-8234-123456789abc', username: 'browse-review', is_admin: true }
const token = `eyJhbGciOiJub25lIn0.${Buffer.from(JSON.stringify({ exp: 4102444800 })).toString('base64url')}.test`
const libraries = [
  { id: 'films', name: 'Review films', library_type: 'movie' },
  { id: 'other', name: 'Other films', library_type: 'movie' },
  { id: 'music', name: 'Review music', library_type: 'music' },
]
const titles = Array.from({ length: 250 }, (_, i) => ({ id: `film-${i}`, title: `Review film ${String(i).padStart(3, '0')}`, media_type: 'movie', library_id: 'films' }))
const albums = titles.map((item, i) => ({ ...item, id: `album-${i}`, title: `Review album ${String(i).padStart(3, '0')}`, media_type: 'music', library_id: 'music' }))
const artists = titles.map((_, i) => ({ name: `Review artist ${String(i).padStart(3, '0')}`, album_count: 1 }))

async function fixture(browser, { queue = false, native = false } = {}) {
  const context = await browser.newContext({ viewport: { width: native ? 390 : 1440, height: native ? 844 : 900 }, locale: 'en-US' })
  const requests = []
  await context.addInitScript(({ user, token, queue, native }) => {
    localStorage.setItem('token', token)
    localStorage.setItem('user', JSON.stringify(user))
    if (queue) {
      const tracks = Array.from({ length: 15 }, (_, i) => ({ mediaFileId: `track-${i}`, trackTitle: `Review song ${i + 1}`, albumId: 'album-1', albumTitle: 'Review album', artist: 'Review artist', mediaType: 'music', durationSeconds: 240 }))
      localStorage.setItem('matinee.playback.queue', JSON.stringify({ owner: JSON.stringify([location.origin, user.id]), queue: JSON.stringify({ queue: tracks, orderedQueue: tracks, index: 3, shuffleMode: 'off' }) }))
    }
    if (native) {
      localStorage.setItem('serverBaseUrl', location.origin)
      const callbacks = new Map()
      window.testBack = () => callbacks.get('App.backButton')?.({ canGoBack: false })
      window.testExits = 0
      window.CapacitorCustomPlatform = { name: 'android' }
      const methods = ['removeListener', 'exitApp', 'getLaunchUrl', 'getInfo', 'getId', 'getStatus', 'get', 'set', 'remove', 'keys', 'insets', 'enter', 'exit', 'setColors', 'setStyle', 'show', 'hide', 'lock', 'checkPermissions', 'requestPermissions', 'setStrings', 'list', 'getState', 'configure', 'log']
      window.Capacitor = {
        isNativePlatform: () => true,
        getPlatform: () => 'android',
        PluginHeaders: ['App', 'Device', 'Network', 'Preferences', 'Immersive', 'SystemBars', 'OrientationLock', 'LocalNotifications', 'BackgroundDownloader', 'MediaSession', 'Filesystem'].map((name) => ({ name, methods: [{ name: 'addListener', rtype: 'callback' }, ...methods.map((method) => ({ name: method, rtype: 'promise' }))] })),
        nativeCallback(plugin, method, options, callback) {
          if (method === 'addListener') callbacks.set(`${plugin}.${options.eventName}`, callback)
          if (plugin === 'App' && options.eventName === 'backButton') window.testBackReady = true
          return Promise.resolve(`${plugin}.${options.eventName}`)
        },
        nativePromise(plugin, method) {
          if (plugin === 'App' && method === 'exitApp') window.testExits++
          return Promise.resolve({ value: null, connected: true, connectionType: 'wifi', platform: 'android', identifier: 'test-device', top: 0, right: 0, bottom: 0, left: 0, display: 'granted', downloads: [], keys: [] })
        },
      }
    }
  }, { user, token, queue, native })
  await context.route('**/api/**', async (route) => {
    const url = new URL(route.request().url())
    requests.push({ path: url.pathname, method: route.request().method(), body: route.request().postDataJSON() })
    let data = {}
    if (url.pathname === '/api/auth/status') data = { needs_setup: false }
    else if (url.pathname === '/api/version') data = { api_version: 3 }
    else if (url.pathname === '/api/me/account') data = { ...user, ui_language: 'en', ui_theme: 'dark', kids_mode_active: false }
    else if (url.pathname === '/api/me/asset-token') data = { token: 'assets', expires_at: '2099-01-01T00:00:00Z' }
    else if (url.pathname === '/api/libraries') data = libraries
    else if (url.pathname.startsWith('/api/libraries/')) {
      await new Promise((resolve) => setTimeout(resolve, 150))
      data = libraries.find((item) => item.id === url.pathname.split('/').at(-1)) ?? {}
    } else if (url.pathname === '/api/media') data = { media: titles, total: titles.length }
    else if (url.pathname === '/api/music') data = { media: albums, total: albums.length }
    else if (url.pathname === '/api/media/letters') data = { letters: [{ letter: 'R', index: 0 }] }
    else if (url.pathname.startsWith('/api/media/film-')) data = { ...titles[Number(url.pathname.split('-').at(-1))], files: [] }
    else if (url.pathname === '/api/music/artists') data = artists
    else if (['/api/genres', '/api/playback/recent', '/api/music/recent', '/api/music/favorites', '/api/jobs', '/api/plugins', '/api/users'].includes(url.pathname)) data = []
    else if (url.pathname === '/api/lists') data = { lists: [] }
    else if (url.pathname === '/api/playlists') data = { playlists: [{ id: 'review-playlist', name: 'Review playlist', owner: true }] }
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(data) })
  })
  const page = await context.newPage()
  page.setDefaultTimeout(10000)
  return { context, page, requests }
}

async function readyLibrary(page, library = libraries[0]) {
  await page.getByRole('heading', { name: library.name, exact: true }).waitFor()
  await page.locator(`main a[href^="/${library.library_type === 'music' ? 'music' : 'movies'}/detail"]`).first().waitFor()
}

async function scrollLibrary(page, top) {
  await page.locator('main').evaluate((main, value) => { main.scrollTop = value }, top)
  await page.waitForFunction((value) => Object.entries(sessionStorage).some(([key, raw]) => key.startsWith('libraryScroll:') && JSON.parse(raw).top === value), top)
  assert.equal(await page.locator('main').evaluate((main) => main.scrollTop), top)
}

async function clickVisibleCard(page, selector) {
  const links = page.locator(selector)
  for (const link of await links.all()) {
    const box = await link.boundingBox()
    if (box && box.y >= 120 && box.y + box.height < 800) {
      await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2)
      return
    }
  }
  assert.fail('No fully visible card to open without scrolling')
}

async function expectScroll(page, top) {
  await page.waitForFunction((value) => document.querySelector('main')?.scrollTop === value, top)
  await page.waitForTimeout(200)
  assert.equal(await page.locator('main').evaluate((main) => main.scrollTop), top)
}

test(`library visits and player overlays in ${browserName}`, { skip: !web || !playwright, timeout: 120000 }, async (t) => {
  assert.ok(['chromium', 'firefox', 'webkit'].includes(browserName))
  const engines = await import(playwright)
  const browser = await engines[browserName].launch({ headless: true, ...(browserName === 'chromium' ? { args: ['--no-sandbox'] } : {}) })
  try {
    for (const { top, resize } of [{ top: 37 }, { top: 2173 }, { top: 37, resize: true }]) await t.test(`detail returns restore the exact offset ${top}${resize ? ' after resizing' : ''}`, async () => {
      const { context, page } = await fixture(browser)
      try {
        await page.goto(`${web}/libraries/detail?id=films`)
        await readyLibrary(page)
        await scrollLibrary(page, top)
        await clickVisibleCard(page, 'main a[href^="/movies/detail"]')
        await page.waitForURL('**/movies/detail*')
        if (resize) await page.setViewportSize({ width: 390, height: 844 })
        await page.goBack()
        await readyLibrary(page)
        await expectScroll(page, top)
      } finally { await context.close() }
    })

    for (const destination of ['/', '/libraries/detail?id=other', '/settings']) await t.test(`leaving for ${destination} resets the library visit`, async () => {
      const { context, page } = await fixture(browser)
      try {
        await page.goto(`${web}/libraries/detail?id=films`)
        await readyLibrary(page)
        await scrollLibrary(page, 2173)
        await page.locator(`nav a[href="${destination}"]`).filter({ visible: true }).first().click()
        await page.waitForURL(`${web}${destination}`)
        await page.waitForFunction(() => !Object.keys(sessionStorage).some((key) => key.startsWith('libraryScroll:library:films|')))
        await page.locator('nav a[href="/libraries/detail?id=films"]').filter({ visible: true }).first().click()
        await readyLibrary(page)
        await expectScroll(page, 0)
      } finally { await context.close() }
    })

    await t.test('the music artists tab and its offset survive an artist detail visit', async () => {
      const { context, page } = await fixture(browser)
      try {
        await page.goto(`${web}/libraries/detail?id=music`)
        await readyLibrary(page, libraries[2])
        await page.getByRole('button', { name: 'Artists', exact: true }).click()
        await page.locator('main .artist-grid a').first().waitFor()
        await scrollLibrary(page, 1379)
        await clickVisibleCard(page, 'main .artist-grid a')
        await page.waitForURL('**/music/artist*')
        await page.goBack()
        await page.locator('main .artist-grid a').first().waitFor()
        assert.equal(await page.getByRole('button', { name: 'Artists', exact: true }).getAttribute('aria-pressed'), 'true')
        await expectScroll(page, 1379)
        await page.locator('nav a[href="/"]').filter({ visible: true }).first().click()
        await page.waitForURL(`${web}/`)
        await page.locator('nav a[href="/libraries/detail?id=music"]').filter({ visible: true }).first().click()
        await readyLibrary(page, libraries[2])
        assert.equal(await page.getByRole('button', { name: 'Albums', exact: true }).getAttribute('aria-pressed'), 'true')
        await expectScroll(page, 0)
      } finally { await context.close() }
    })

    await t.test('Up next uses shared track rows and keeps keyboard focus in the player', async () => {
      const { context, page } = await fixture(browser, { queue: true })
      try {
        await page.goto(`${web}/`)
        const opener = page.getByTitle('Expand player', { exact: true }).filter({ visible: true })
        await opener.click()
        const player = page.getByRole('dialog', { name: 'Now playing', exact: true })
        const upNext = player.getByRole('button', { name: 'Up next', exact: true })
        assert.equal(await upNext.getAttribute('aria-pressed'), 'false')
        await upNext.click()
        assert.equal(await upNext.getAttribute('aria-pressed'), 'true')
        assert.match(await player.getByRole('slider', { name: 'Seek', exact: true }).getAttribute('aria-valuetext') ?? '', /^\d+:\d\d$/)
        assert.equal(await player.locator('ol > li').count(), 15)
        assert.equal(await player.locator('ol > li[data-active=true]').count(), 1)
        await player.getByRole('button', { name: 'Minimize player', exact: true }).focus()
        await page.keyboard.press('Shift+Tab')
        assert.equal(await player.evaluate((panel) => panel.contains(document.activeElement)), true)
        await page.keyboard.press('Tab')
        assert.equal(await player.getByRole('button', { name: 'Minimize player', exact: true }).evaluate((button) => document.activeElement === button), true)
        await page.keyboard.press('Escape')
        await player.waitFor({ state: 'hidden' })
        assert.equal(await opener.evaluate((button) => document.activeElement === button), true)
        await page.setViewportSize({ width: 390, height: 844 })
        await opener.click()
        await player.getByRole('button', { name: 'Up next', exact: true }).click()
        const row = await player.locator('ol > li').first().boundingBox()
        assert.ok(row && row.width >= 380, `Queue row is ${row?.width}px wide`)
        await page.keyboard.press('Escape')
        await player.waitFor({ state: 'hidden' })
        assert.equal(await opener.evaluate((button) => document.activeElement === button), true)
      } finally { await context.close() }
    })

    await t.test('player popovers accept keyboard input and return focus to their opener', async () => {
      const { context, page, requests } = await fixture(browser, { queue: true })
      try {
        await page.goto(`${web}/`)
        await page.getByTitle('Expand player', { exact: true }).filter({ visible: true }).click()
        const player = page.getByRole('dialog', { name: 'Now playing', exact: true })
        const sleep = player.getByRole('button', { name: 'Sleep timer', exact: true })
        await sleep.click()
        await page.getByRole('button', { name: 'Off', exact: true }).waitFor()
        await page.keyboard.press('Tab')
        assert.equal(await page.getByRole('button', { name: '15 min', exact: true }).evaluate((button) => document.activeElement === button), true)
        await page.keyboard.press('Enter')
        await page.getByRole('button', { name: '15 min', exact: true }).waitFor({ state: 'hidden' })
        assert.equal(await sleep.evaluate((button) => document.activeElement === button), true)
        const add = player.getByTitle('Add to playlist', { exact: true })
        await add.click()
        const playlist = page.getByRole('button', { name: 'Review playlist', exact: true })
        await playlist.waitFor()
        const input = page.getByPlaceholder('New playlist name', { exact: true })
        await input.focus()
        await page.keyboard.press('Shift+Tab')
        assert.equal(await playlist.evaluate((button) => document.activeElement === button), true)
        const added = page.waitForResponse((response) => new URL(response.url()).pathname === '/api/playlists/review-playlist/tracks' && response.request().method() === 'POST')
        await page.keyboard.press('Enter')
        await added
        assert.equal(requests.filter((request) => request.path === '/api/playlists/review-playlist/tracks' && request.method === 'POST').length, 1)
        await page.keyboard.press('Escape')
        await playlist.waitFor({ state: 'hidden' })
        assert.equal(await add.evaluate((button) => document.activeElement === button), true)
        assert.equal(await player.isVisible(), true)
      } finally { await context.close() }
    })

    await t.test('Android exit confirmation is compact and second back exits', async () => {
      const { context, page } = await fixture(browser, { native: true })
      try {
        await page.goto(`${web}/`)
        await page.waitForFunction(() => window.testBackReady === true)
        await page.evaluate(() => window.testBack())
        const dialog = page.getByRole('dialog', { name: 'Close Matinee?', exact: true })
        await dialog.waitFor()
        await dialog.getByText('Press back again to close the app.', { exact: true }).waitFor()
        const box = await dialog.boundingBox()
        assert.ok(box && box.height < 422 && box.width < 390 && box.y > 80, JSON.stringify(box))
        await dialog.getByRole('button', { name: 'Cancel', exact: true }).last().click()
        await dialog.waitFor({ state: 'hidden' })
        assert.equal(await page.evaluate(() => window.testExits), 0)
        await page.evaluate(() => window.testBack())
        await dialog.waitFor()
        await page.evaluate(() => window.testBack())
        await page.waitForFunction(() => window.testExits === 1)
      } finally { await context.close() }
    })
  } finally { await browser.close() }
})
