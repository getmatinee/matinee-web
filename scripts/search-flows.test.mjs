// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Browser regressions for complete search sections, retryable failures and playlist song additions

import assert from 'node:assert/strict'
import test from 'node:test'

const web = process.env.MATINEE_TEST_WEB_URL
const playwright = process.env.MATINEE_TEST_PLAYWRIGHT
const browserName = process.env.MATINEE_TEST_BROWSER || 'chromium'
const user = { id: '12345678-1234-4234-8234-123456789abc', username: 'search-review', is_admin: false }
const token = `eyJhbGciOiJub25lIn0.${Buffer.from(JSON.stringify({ exp: 4102444800 })).toString('base64url')}.test`
const playlist = { id: 'search-playlist', name: 'Search playlist', owner: true, is_public: false, track_count: 1 }
const track = (n) => ({ media_file_id: `track-${n}`, track_title: `Song ${n}`, album_id: 'album', album_title: 'Matching album', track_number: n })

function deferred() {
  let resolve
  const promise = new Promise((done) => { resolve = done })
  return { promise, resolve }
}

async function fixture(browser, reply) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'en-US' })
  await context.addInitScript(({ user, token }) => {
    localStorage.setItem('token', token)
    localStorage.setItem('user', JSON.stringify(user))
  }, { user, token })
  await context.route('**/api/**', async (route) => {
    const request = route.request()
    const url = new URL(request.url())
    const custom = await reply(url, request)
    let data = custom?.data ?? {}
    if (!custom) {
      if (url.pathname === '/api/auth/status') data = { needs_setup: false }
      else if (url.pathname === '/api/version') data = { api_version: 3 }
      else if (url.pathname === '/api/me/account') data = { ...user, ui_language: 'en', ui_theme: 'dark', kids_mode_active: false }
      else if (url.pathname === '/api/me/asset-token') data = { token: 'assets', expires_at: '2099-01-01T00:00:00Z' }
      else if (['/api/libraries', '/api/genres', '/api/playback/recent', '/api/music/recent', '/api/music/favorites'].includes(url.pathname)) data = []
      else if (url.pathname === '/api/lists') data = { lists: [] }
      else if (url.pathname === '/api/playlists') data = { playlists: [playlist] }
    }
    await route.fulfill({ status: custom?.status ?? 200, contentType: 'application/json', body: JSON.stringify(data) })
  })
  const page = await context.newPage()
  page.setDefaultTimeout(10000)
  return { context, page }
}

test(`search and playlist flows in ${browserName}`, { skip: !web || !playwright, timeout: 90000 }, async (t) => {
  assert.ok(['chromium', 'firefox', 'webkit'].includes(browserName))
  const engines = await import(playwright)
  const browser = await engines[browserName].launch({ headless: true, ...(browserName === 'chromium' ? { args: ['--no-sandbox'] } : {}) })
  try {
    await t.test('full search shows every returned song and the server truncation notice', async () => {
      const { context, page } = await fixture(browser, async (url) => url.pathname === '/api/search' ? { data: {
        media: [], artists: [], people: [], tracks: Array.from({ length: 20 }, (_, i) => track(i + 1)),
        has_more: { media: false, tracks: url.searchParams.get('q') === 'many', artists: false, people: false },
      } } : undefined)
      try {
        await page.goto(`${web}/search?q=many`)
        await page.getByText('Song 20', { exact: true }).waitFor()
        assert.equal(await page.locator('main ol > li').count(), 20)
        assert.equal(await page.locator('main p[role=status]').count(), 1)
        await page.goto(`${web}/search?q=complete`)
        await page.getByText('Song 20', { exact: true }).waitFor()
        assert.equal(await page.locator('main p[role=status]').count(), 0)
      } finally { await context.close() }
    })

    await t.test('suggestion failures offer retry instead of claiming no matches', async () => {
      let searches = 0
      const { context, page } = await fixture(browser, async (url) => {
        if (url.pathname !== '/api/search') return undefined
        searches++
        return searches === 1 ? { status: 503, data: { error: 'offline' } } : { data: {
          media: [{ id: 'match', title: 'Search recovered', media_type: 'movie' }], artists: [], people: [], tracks: [],
        } }
      })
      try {
        await page.goto(`${web}/`)
        await page.locator('header input[name=q]').fill('recover')
        const dropdown = page.getByRole('listbox')
        await dropdown.getByRole('alert').waitFor()
        assert.equal(await dropdown.getByText(/No results/).count(), 0)
        await dropdown.getByRole('button', { name: 'Retry', exact: true }).click()
        await dropdown.getByRole('link').filter({ hasText: 'Search recovered' }).waitFor()
        assert.equal(searches, 2)
      } finally { await context.close() }
    })

    await t.test('suggestions stay open while the keyboard walks through them and close once the focus leaves', async () => {
      const { context, page } = await fixture(browser, async (url) => url.pathname === '/api/search' ? { data: {
        media: [1, 2].map((n) => ({ id: `match-${n}`, title: `Match ${n}`, media_type: 'movie' })), artists: [], people: [], tracks: [],
      } } : undefined)
      try {
        await page.goto(`${web}/`)
        const input = page.locator('header input[name=q]')
        await input.fill('match')
        const dropdown = page.getByRole('listbox')
        const second = dropdown.getByRole('link').filter({ hasText: 'Match 2' })
        await second.waitFor()
        await second.focus()
        await page.waitForTimeout(400)
        assert.equal(await second.evaluate((link) => link === document.activeElement), true, 'the focused suggestion is still there')
        await page.keyboard.press('Escape')
        await dropdown.waitFor({ state: 'detached' })
        assert.equal(await input.evaluate((field) => field === document.activeElement), true, 'closing the list returns the focus to the field')
        await input.fill('match 2')
        await second.waitFor()
        await page.locator('header button').last().focus()
        await dropdown.waitFor({ state: 'detached' })
      } finally { await context.close() }
    })

    await t.test('song and album additions share membership and in-flight requests', async () => {
      const started = deferred()
      const release = deferred()
      const third = deferred()
      const posted = []
      let searches = 0
      const { context, page } = await fixture(browser, async (url, request) => {
        if (url.pathname === '/api/search') {
          assert.equal(url.searchParams.get('q'), 's')
          assert.equal(url.searchParams.get('types'), 'music')
          assert.equal(url.searchParams.get('groups'), 'media,tracks')
          searches++
          if (searches === 1) return { status: 503, data: { error: 'offline' } }
          return { data: {
            media: [{ id: 'album', title: 'Matching album', media_type: 'music' }], artists: [], people: [],
            tracks: [track(1), track(2)], has_more: { media: false, tracks: false },
          } }
        }
        if (url.pathname === '/api/media/album') return { data: { files: [1, 2, 3].map((n) => ({ id: `track-${n}`, title: `Song ${n}`, track_number: n })) } }
        if (url.pathname === '/api/playlists/search-playlist') return { data: { playlist, tracks: [track(1)], ghost_tracks: [] } }
        if (url.pathname === '/api/playlists/search-playlist/tracks' && request.method() === 'POST') {
          const id = request.postDataJSON().media_file_id
          posted.push(id)
          if (id === 'track-2') { started.resolve(); await release.promise }
          if (id === 'track-3') third.resolve()
          return { data: { message: 'added' } }
        }
        return undefined
      })
      try {
        await page.goto(`${web}/playlists?id=search-playlist`)
        await page.getByRole('button', { name: 'Add tracks', exact: true }).click()
        const dialog = page.getByRole('dialog', { name: 'Add to Search playlist', exact: true })
        await dialog.locator('input[name=q]').fill('s')
        await dialog.getByRole('alert').waitFor()
        await dialog.getByRole('button', { name: 'Retry', exact: true }).click()
        await dialog.getByText('Song 2', { exact: true }).waitFor()
        const songOne = dialog.locator('ol > li').filter({ has: page.getByText('Song 1', { exact: true }) })
        assert.equal(await songOne.getByLabel('Added', { exact: true }).count(), 1)
        const songTwo = dialog.locator('ol > li').filter({ has: page.getByText('Song 2', { exact: true }) })
        await songTwo.getByRole('button', { name: 'Add', exact: true }).click()
        await started.promise
        await dialog.getByRole('button', { name: 'Add all', exact: true }).click()
        release.resolve()
        await third.promise
        assert.deepEqual(posted, ['track-2', 'track-3'])
      } finally { release.resolve(); await context.close() }
    })
  } finally { await browser.close() }
})
