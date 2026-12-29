// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Production browser regressions for session navigation and detail ownership with isolated API replies

import assert from 'node:assert/strict'
import test from 'node:test'

const web = process.env.MATINEE_TEST_WEB_URL
const playwright = process.env.MATINEE_TEST_PLAYWRIGHT
const browserName = process.env.MATINEE_TEST_BROWSER || 'chromium'
const user = { id: '12345678-1234-4234-8234-123456789abc', username: 'review-user', email: 'review@example.test', is_admin: false }
const token = `eyJhbGciOiJub25lIn0.${Buffer.from(JSON.stringify({ exp: 4102444800 })).toString('base64url')}.test`

function deferred() {
  let resolve
  const promise = new Promise((done) => { resolve = done })
  return { promise, resolve }
}

async function fixture(browser, { authenticated = false, secure = false, reply } = {}) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'en-US' })
  const origin = secure ? 'https://matinee.test' : web
  const requests = []
  if (authenticated) {
    await context.addInitScript(({ user, token }) => {
      localStorage.setItem('token', token)
      localStorage.setItem('user', JSON.stringify(user))
    }, { user, token })
  }
  if (secure) {
    await context.route(`${origin}/**`, async (route) => {
      const url = new URL(route.request().url())
      const response = await context.request.get(`${web}${url.pathname}${url.search}`)
      await route.fulfill({ response })
    })
  }
  await context.route('**/api/**', async (route) => {
    const request = route.request()
    const url = new URL(request.url())
    requests.push({ path: url.pathname, method: request.method(), body: request.postDataJSON() })
    const custom = await reply?.(url, request)
    let data = custom?.data ?? {}
    if (!custom) {
      if (url.pathname === '/api/auth/status') data = { needs_setup: false }
      else if (url.pathname === '/api/version') data = { api_version: 3 }
      else if (url.pathname === '/api/auth/login') data = { token, refresh_token: 'review-refresh', user }
      else if (url.pathname === '/api/me/account') data = { ...user, ui_language: 'en', ui_theme: 'dark', kids_mode_active: false }
      else if (url.pathname === '/api/me/asset-token') data = { token: 'assets', expires_at: '2099-01-01T00:00:00Z' }
      else if (['/api/libraries', '/api/genres', '/api/playback/recent', '/api/music/recent'].includes(url.pathname)) data = []
      else if (url.pathname === '/api/lists') data = { lists: [] }
      else if (url.pathname === '/api/playlists') data = { playlists: [] }
    }
    await route.fulfill({ status: custom?.status ?? 200, contentType: 'application/json', body: JSON.stringify(data) })
  })
  const page = await context.newPage()
  page.setDefaultTimeout(10000)
  return { context, page, origin, requests }
}

async function signIn(page) {
  await page.locator('input[name=username]').fill(user.username)
  await page.locator('input[name=password]').fill('disposable-password')
  await page.locator('button[type=submit]').click()
}

test(`session, detail and TV approval flows in ${browserName}`, { skip: !web || !playwright, timeout: 90000 }, async (t) => {
  assert.ok(['chromium', 'firefox', 'webkit'].includes(browserName), 'Unsupported MATINEE_TEST_BROWSER')
  const engines = await import(playwright)
  const browser = await engines[browserName].launch({ headless: true, ...(browserName === 'chromium' ? { args: ['--no-sandbox'] } : {}) })
  try {
    await t.test('fresh navigation can sign in and out repeatedly without getting stuck', async () => {
      const { context, page, origin } = await fixture(browser)
      try {
        await page.goto(origin + '/')
        for (let cycle = 0; cycle < 2; cycle++) {
          await page.waitForURL('**/login')
          await signIn(page)
          await page.waitForURL(origin + '/')
          await page.getByRole('button', { name: 'User', exact: true }).click()
          await page.getByText('Sign out', { exact: true }).click()
          await page.waitForURL('**/login')
          assert.equal(await page.evaluate(() => localStorage.getItem('token')), null)
        }
      } finally { await context.close() }
    })

    await t.test('late library responses cannot replace the currently selected library', async () => {
      const started = deferred()
      const release = deferred()
      const alpha = { id: 'library-a', name: 'Library Alpha', library_type: 'movie' }
      const beta = { id: 'library-b', name: 'Library Beta', library_type: 'movie' }
      const { context, page, origin } = await fixture(browser, { authenticated: true, reply: async (url) => {
        if (url.pathname === '/api/libraries') return { data: [alpha, beta] }
        if (url.pathname === '/api/libraries/library-a') {
          started.resolve()
          await release.promise
          return { data: alpha }
        }
        if (url.pathname === '/api/libraries/library-b') return { data: beta }
        if (url.pathname === '/api/media') return { data: { media: [{ id: 'film-b', title: 'Film Beta', media_type: 'movie' }], total: 1 } }
        if (url.pathname === '/api/media/letters') return { data: { letters: [{ letter: 'F', index: 0 }] } }
      } })
      try {
        await page.goto(origin + '/libraries/detail?id=library-a')
        await started.promise
        await page.getByRole('link', { name: beta.name, exact: true }).click()
        await page.getByText('Film Beta', { exact: true }).waitFor()
        const response = page.waitForResponse((answer) => new URL(answer.url()).pathname === '/api/libraries/library-a')
        release.resolve()
        await response
        await page.waitForTimeout(150)
        assert.match(page.url(), /id=library-b$/)
        assert.equal(await page.getByRole('heading', { name: beta.name, exact: true }).count(), 1)
        assert.equal(await page.getByRole('heading', { name: alpha.name, exact: true }).count(), 0)
        assert.equal(await page.getByText('Film Beta', { exact: true }).count(), 1)
      } finally { release.resolve(); await context.close() }
    })

    await t.test('changing the password signs out only after the server accepts it', async () => {
      let accept = false
      const { context, page, origin, requests } = await fixture(browser, { authenticated: true, reply: (url) => {
        if (url.pathname === '/api/me/password') return accept
          ? { data: { status: 'ok' } }
          : { status: 400, data: { error: 'Current password is incorrect' } }
      } })
      try {
        await page.goto(origin + '/')
        await page.getByRole('button', { name: 'User', exact: true }).click()
        await page.getByText('Settings', { exact: true }).click()
        await page.getByRole('button', { name: 'Security', exact: true }).filter({ visible: true }).click()
        await page.getByRole('dialog').getByRole('button', { name: /^Change/ }).click()
        await page.locator('input[name=currentPassword]').fill('old-password')
        await page.locator('input[name=newPassword]').fill('replacement-password')
        await page.locator('input[name=confirmPassword]').fill('replacement-password')
        await page.getByRole('button', { name: 'Change password', exact: true }).click()
        await page.getByText('Current password is incorrect', { exact: true }).waitFor()
        assert.equal(await page.evaluate(() => localStorage.getItem('token')), token)
        assert.equal(requests.filter((request) => request.path === '/api/auth/logout').length, 0)
        accept = true
        await page.getByRole('button', { name: 'Change password', exact: true }).click()
        await page.waitForURL('**/login')
        assert.deepEqual(await page.evaluate(() => ['token', 'user', 'refresh_token'].map((key) => localStorage.getItem(key))), [null, null, null])
      } finally { await context.close() }
    })
  } finally { await browser.close() }
})
