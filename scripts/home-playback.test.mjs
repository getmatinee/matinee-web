// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Home playback keeps the latest selection when earlier album requests finish late

import assert from 'node:assert/strict'
import test from 'node:test'

const web = process.env.MATINEE_TEST_WEB_URL
const playwright = process.env.MATINEE_TEST_PLAYWRIGHT
const user = { id: '12345678-1234-4234-8234-123456789abc', username: 'playback-review', is_admin: false }
const token = `eyJhbGciOiJub25lIn0.${Buffer.from(JSON.stringify({ exp: 4102444800 })).toString('base64url')}.test`
const books = ['A', 'B'].map((name) => ({
  id: `book-${name}`, title: `Book ${name}`, media_type: 'audiobook', library_id: 'books',
  files: [{ id: `file-${name}`, title: `Chapter ${name}`, duration_seconds: 600, track_number: 1 }],
}))

test('home playback selection and touch controls', { skip: !web || !playwright, timeout: 60000 }, async (t) => {
  const { chromium } = await import(playwright)
  const browser = await chromium.launch({ headless: true, args: ['--no-sandbox'] })
  try {
    for (const oldFailure of [false, true]) {
      await t.test(oldFailure ? 'late failure does not interrupt the selected book' : 'late success does not replace the selected book', async () => {
        const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, locale: 'en-US' })
        await context.addInitScript(({ user, token }) => {
          localStorage.setItem('token', token)
          localStorage.setItem('user', JSON.stringify(user))
          HTMLMediaElement.prototype.play = function () {
            this.dispatchEvent(new Event('playing'))
            return Promise.resolve()
          }
        }, { user, token })
        let releaseOld
        let oldStarted
        const oldReady = new Promise((resolve) => { oldStarted = resolve })
        const oldDone = new Promise((resolve) => { releaseOld = resolve })
        const sessions = []
        await context.route('**/api/**', async (route) => {
          const url = new URL(route.request().url())
          let data = {}
          let status = 200
          if (url.pathname === '/api/auth/status') data = { needs_setup: false }
          else if (url.pathname === '/api/version') data = { api_version: 3 }
          else if (url.pathname === '/api/me/account') data = { ...user, ui_language: 'en', ui_theme: 'dark', kids_mode_active: false }
          else if (url.pathname === '/api/me/asset-token') data = { token: 'assets', expires_at: '2099-01-01T00:00:00Z' }
          else if (url.pathname === '/api/libraries') data = [{ id: 'books', name: 'Books', library_type: 'audiobooks' }]
          else if (url.pathname === '/api/libraries/books/recent') data = { media: [], total: 2 }
          else if (url.pathname === '/api/playback/recent') data = books.map((book) => ({ media_id: book.id, media_file_id: book.files[0].id, title: book.title, media_type: 'audiobook', current_time_seconds: 120, duration_seconds: 600 }))
          else if (url.pathname === '/api/media/book-A') {
            oldStarted()
            await oldDone
            status = oldFailure ? 503 : 200
            data = oldFailure ? { error: 'Old request failed' } : books[0]
          } else if (url.pathname === '/api/media/book-B') data = books[1]
          else if (url.pathname === '/api/stream/sessions' && route.request().method() === 'POST') {
            sessions.push(route.request().postDataJSON().media_file_id)
            data = { url: '/api/fixture-audio', attempt_id: `attempt-${sessions.length}`, duration: 600, format: 'audio' }
          } else if (url.pathname === '/api/playback/state') data = { status: 'updated' }
          else if (['/api/genres', '/api/music/recent', '/api/music/favorites'].includes(url.pathname)) data = []
          else if (url.pathname === '/api/lists') data = { lists: [] }
          else if (url.pathname === '/api/playlists') data = { playlists: [] }
          await route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(data) })
        })
        const page = await context.newPage()
        page.setDefaultTimeout(10000)
        try {
          await page.goto(web)
          const first = page.getByRole('button', { name: 'Play Book A', exact: true })
          await first.waitFor()
          assert.equal(await first.evaluate((button) => getComputedStyle(button).opacity), '1')
          await first.click()
          await oldReady
          await page.getByRole('button', { name: 'Play Book B', exact: true }).click()
          await page.getByTitle('Expand player', { exact: true }).filter({ visible: true }).waitFor()
          await page.waitForFunction(() => localStorage.getItem('matinee.playback.queue')?.includes('file-B'))
          releaseOld()
          await page.waitForTimeout(400)
          assert.ok(sessions.length > 0)
          assert.ok(sessions.every((id) => id === 'file-B'), JSON.stringify(sessions))
          assert.equal(await page.getByText('Could not start playback', { exact: true }).count(), 0)
          const state = await page.evaluate(() => JSON.parse(JSON.parse(localStorage.getItem('matinee.playback.queue')).queue))
          assert.equal(state.queue[state.index].mediaFileId, 'file-B')
          await page.getByRole('button', { name: 'Minimize player', exact: true }).click()
          await page.locator('main a').filter({ has: page.getByRole('heading', { name: 'Book B', exact: true }) }).click()
          await page.waitForURL('**/audiobooks/detail?id=book-B')
        } finally {
          releaseOld()
          await context.close()
        }
      })
    }
  } finally { await browser.close() }
})

test('a row of posters shows its arrows on a touch screen while there is more to see', { skip: !web || !playwright, timeout: 60000 }, async () => {
  const { chromium } = await import(playwright)
  const browser = await chromium.launch({ headless: true, args: ['--no-sandbox'] })
  try {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, locale: 'en-US' })
    await context.addInitScript(({ user, token }) => {
      localStorage.setItem('token', token)
      localStorage.setItem('user', JSON.stringify(user))
    }, { user, token })
    const films = (name, count) => Array.from({ length: count }, (_, i) => ({ id: `${name}-${i}`, title: `${name} ${i}`, media_type: 'movie' }))
    const answers = {
      '/api/auth/status': { needs_setup: false },
      '/api/version': { api_version: 3 },
      '/api/me/account': { ...user, ui_language: 'en', ui_theme: 'dark', kids_mode_active: false },
      '/api/me/asset-token': { token: 'assets', expires_at: '2099-01-01T00:00:00Z' },
      '/api/libraries': [{ id: 'many', name: 'Many', library_type: 'movie' }, { id: 'one', name: 'One', library_type: 'movie' }],
      '/api/libraries/many/recent': { media: films('Long', 8), total: 8 },
      '/api/libraries/one/recent': { media: films('Short', 1), total: 1 },
      '/api/playback/recent': [], '/api/music/recent': [], '/api/lists': { lists: [] }, '/api/playlists': { playlists: [] },
    }
    await context.route('**/api/**', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(answers[new URL(route.request().url()).pathname] ?? {}) }))
    const page = await context.newPage()
    page.setDefaultTimeout(10000)
    await page.goto(web)
    const row = (title) => page.locator('section').filter({ has: page.getByRole('heading', { name: title, exact: true }) })
    await row('Long 0').first().waitFor()
    const next = row('Long 0').getByRole('button', { name: 'Next', exact: true })
    await next.waitFor({ state: 'visible' })
    await next.tap()
    await row('Long 0').getByRole('button', { name: 'Previous', exact: true, disabled: false }).waitFor({ state: 'visible' })
    assert.equal(await row('Short 0').getByRole('button', { name: 'Next', exact: true }).count(), 0, 'one film has nothing to scroll to')
    await context.close()
  } finally { await browser.close() }
})
