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

async function fixture(browser, { authenticated = false, secure = false, width = 1440, reply } = {}) {
  const context = await browser.newContext({ viewport: { width, height: 900 }, locale: 'en-US' })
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

test(`session, detail and TV approval flows in ${browserName}`, { skip: !web || !playwright, timeout: 180000 }, async (t) => {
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

    await t.test('every page carries its own name in the browser tab, and the home page the name of the site', async () => {
      const library = { id: 'library-a', name: 'Library Alpha', library_type: 'movie' }
      const film = { id: 'film-a', title: 'Night Train', media_type: 'movie', library_id: library.id }
      const { context, page, origin } = await fixture(browser, { authenticated: true, reply: (url) => {
        if (url.pathname === '/api/libraries') return { data: [library] }
        if (url.pathname === '/api/libraries/library-a') return { data: library }
        if (url.pathname === '/api/media') return { data: { media: [film], total: 1 } }
        if (url.pathname === '/api/media/film-a') return { data: { ...film, files: [] } }
      } })
      const titled = (title) => page.waitForFunction((wanted) => document.title === wanted, title)
      try {
        await page.goto(origin + '/login')
        await page.waitForURL(origin + '/')
        const site = await (await page.waitForFunction(() => document.title.startsWith('Matinee | ') && document.title)).jsonValue()
        await page.getByRole('link', { name: library.name, exact: true }).first().click()
        await titled('Library Alpha | Matinee')
        await page.locator('main a[href^="/movies/detail"]').first().click()
        await titled('Night Train | Matinee')
        await page.evaluate(() => {
          const late = document.createElement('title')
          late.textContent = 'Matinee'
          document.querySelector('title').before(late)
        })
        await titled('Night Train | Matinee')
        await page.goBack()
        await titled('Library Alpha | Matinee')
        await page.goto(origin + '/playlists')
        await titled('Playlists | Matinee')
        await page.goto(origin + '/')
        await page.getByRole('link', { name: library.name, exact: true }).first().waitFor()
        await titled(site)
        assert.match(site, /^Matinee \| /)
      } finally { await context.close() }
    })

    await t.test('a refused confirmation link says why until a new mail is asked for', async () => {
      for (const [error, text] of [['invalid_token', 'This link is invalid or has expired'], ['too_many_attempts', 'Too many attempts, try again later']]) {
        const { context, page, origin } = await fixture(browser, { reply: (url) => {
          if (url.pathname === '/api/auth/status') return { data: { needs_setup: false, allow_self_registration: true, require_registration_secret: false } }
          if (url.pathname === '/api/auth/registration/start') return { data: { session_id: 'session' } }
        } })
        try {
          await page.goto(`${origin}/register?error=${error}`)
          const notice = page.getByText(text, { exact: true })
          await notice.waitFor()
          await page.locator('input[type=email]').fill('new@example.test')
          await page.locator('button[type=submit]').click()
          await notice.waitFor({ state: 'detached' })
        } finally { await context.close() }
      }
    })

    await t.test('a refused reset link makes way for the form that sends a new one', async () => {
      const { context, page, origin, requests } = await fixture(browser, { reply: (url) => {
        if (url.pathname === '/api/auth/password-reset/complete') return { status: 400, data: { error: 'Invalid link', code: 'errors.resetLinkInvalid' } }
      } })
      try {
        await page.goto(origin + '/reset-password?token=spent')
        for (const index of [0, 1]) await page.locator('input[type=password]').nth(index).fill('replacement-password')
        await page.locator('button[type=submit]').click()
        await page.getByText('This link is invalid or has expired', { exact: true }).waitFor()
        assert.equal(await page.locator('input[type=password]').count(), 0)
        await page.locator('input:not([type=password])').first().fill('review@example.test')
        await page.locator('button[type=submit]').click()
        await page.waitForFunction(() => !document.querySelector('input'))
        assert.equal(requests.filter((request) => request.path === '/api/auth/password-reset').length, 1)
      } finally { await context.close() }
    })

    await t.test('an expired single sign-on brings the ordinary sign-in back, and a wrong code does not', async () => {
      let expired = false
      const { context, page, origin } = await fixture(browser, { reply: (url, request) => {
        if (url.pathname !== '/api/auth/sso/exchange') return
        if (!request.postDataJSON().totp_code) return { data: { two_factor_required: true } }
        return expired
          ? { status: 401, data: { error: 'Ticket expired', code: 'errors.ssoTicketInvalid' } }
          : { status: 401, data: { error: 'Invalid code', code: 'errors.totpInvalid' } }
      } })
      try {
        await page.goto(origin + '/login?sso_ticket=ticket')
        const code = page.locator('input[name=code]')
        await code.fill('000000')
        await page.locator('button[type=submit]').click()
        await page.getByRole('alert').filter({ hasText: /./ }).first().waitFor()
        assert.deepEqual([await code.count(), await page.locator('input[name=password]').count()], [1, 0])
        expired = true
        await page.locator('button[type=submit]').click()
        await page.locator('input[name=password]').waitFor()
        assert.equal(await code.count(), 0)
        await page.getByText('This sign-in has expired. Start again', { exact: true }).waitFor()
        await signIn(page)
        await page.waitForURL(origin + '/')
      } finally { await context.close() }
    })

    await t.test('a playlist that is gone is named as such, and Back leads past it', async () => {
      const { context, page, origin } = await fixture(browser, { authenticated: true, reply: (url) => {
        if (url.pathname === '/api/playlists') return { data: { playlists: [{ id: 'kept', name: 'Road trip', owner: true }] } }
      } })
      try {
        await page.goto(origin + '/downloads')
        await page.goto(origin + '/playlists?id=deleted')
        await page.getByText('Playlist not found', { exact: true }).waitFor()
        await page.getByText('Road trip', { exact: true }).first().waitFor()
        assert.equal(page.url(), origin + '/playlists')
        await page.goBack()
        await page.waitForURL(origin + '/downloads', { timeout: 3000 })
      } finally { await context.close() }
    })

    await t.test('an artist or a book series nobody has is reported instead of an empty page', async () => {
      const { context, page, origin } = await fixture(browser, { authenticated: true, reply: (url) => {
        const name = url.searchParams.get('name') ?? url.searchParams.get('album_artist') ?? url.searchParams.get('book_series')
        if (url.pathname === '/api/music/artist') return { data: { artist: name === 'Known only by picture' ? { name, thumb_url: '/thumb.jpg' } : { name } } }
        if (['/api/music', '/api/audiobooks'].includes(url.pathname)) return { data: { media: [], total: 0 } }
      } })
      try {
        await page.goto(origin + '/music/artist?name=Nobody')
        await page.getByText('Artist not found', { exact: true }).waitFor()
        await page.goto(origin + '/audiobooks/series?name=Nothing')
        await page.getByText('Book series not found', { exact: true }).waitFor()
        await page.goto(origin + '/music/artist?name=Known+only+by+picture')
        await page.getByRole('heading', { name: 'Known only by picture' }).waitFor()
        assert.equal(await page.getByText('Artist not found', { exact: true }).count(), 0)
      } finally { await context.close() }
    })

    await t.test('the favourites of an account do not stay marked for the next one', async () => {
      let account = 'first'
      const album = { id: 'album', title: 'Shared album', media_type: 'music', library_id: 'music', files: [
        { id: 'track-1', title: 'First favourite', track_number: 1, duration_seconds: 200 },
        { id: 'track-2', title: 'Second favourite', track_number: 2, duration_seconds: 200 },
      ] }
      const { context, page, origin } = await fixture(browser, { authenticated: true, reply: (url) => {
        if (url.pathname === '/api/music/favorites/ids') return { data: account === 'first' ? ['track-1'] : ['track-2'] }
        if (url.pathname === '/api/media/album') return { data: album }
        if (url.pathname === '/api/libraries') return { data: [{ id: 'music', name: 'Music shelf', library_type: 'music' }] }
        if (url.pathname === '/api/libraries/music') return { data: { id: 'music', name: 'Music shelf', library_type: 'music' } }
        if (url.pathname === '/api/music') return { data: { media: [album], total: 1 } }
        if (url.pathname === '/api/playback/media/album') return { data: [] }
      } })
      const marks = async () => {
        await page.getByText('Second favourite', { exact: true }).first().waitFor()
        await page.getByRole('button', { name: 'Remove from favorites', exact: true }).first().waitFor()
        return page.evaluate(() => [...document.querySelectorAll('button')]
          .filter((button) => /favorites$/.test(button.getAttribute('aria-label') ?? button.title))
          .map((button) => /^Remove/.test(button.getAttribute('aria-label') ?? button.title)))
      }
      try {
        await page.goto(origin + '/music/detail?id=album')
        assert.deepEqual(await marks(), [true, false])
        await page.getByRole('button', { name: 'User', exact: true }).click()
        await page.getByText('Sign out', { exact: true }).click()
        await page.waitForURL('**/login*')
        account = 'second'
        await signIn(page)
        await page.waitForURL((url) => !url.pathname.startsWith('/login'))
        if (!page.url().includes('/music/detail')) {
          await page.getByRole('link', { name: 'Music shelf', exact: true }).first().click()
          await page.locator('main a[href^="/music/detail"]').first().click()
        }
        assert.deepEqual(await marks(), [false, true])
      } finally { await context.close() }
    })

    await t.test('progress the server never got is sent once it answers again', async () => {
      let away = true
      const { context, page, origin, requests } = await fixture(browser, { authenticated: true, reply: (url) => {
        if (url.pathname === '/api/playback/state/batch' && away) return { status: 502, data: null }
      } })
      const batches = () => requests.filter((request) => request.path === '/api/playback/state/batch')
      try {
        await page.goto(origin + '/login')
        await page.waitForURL(origin + '/')
        await page.evaluate((id) => {
          const entry = { media_file_id: 'film', current_time_seconds: 1200, watched: false, client_timestamp: new Date().toISOString() }
          localStorage.setItem('matinee.progressQueue', JSON.stringify({ version: 1, scopes: { [JSON.stringify([location.origin, id])]: { film: entry } } }))
        }, user.id)
        await page.reload()
        for (const until = Date.now() + 10_000; batches().length === 0 && Date.now() < until;) await page.waitForTimeout(50)
        assert.deepEqual(batches()[0]?.body.entries.map((entry) => [entry.media_file_id, entry.current_time_seconds]), [['film', 1200]])
        assert.notEqual(await page.evaluate(() => localStorage.getItem('matinee.progressQueue')), null)
        away = false
        await page.reload()
        await page.waitForFunction(() => localStorage.getItem('matinee.progressQueue') === null)
      } finally { await context.close() }
    })

    await t.test('the database backup is listed only where the server runs it', async () => {
      for (const backup of [true, false]) {
        const admin = { ...user, is_admin: true }
        let saved
        const settings = { database_backup_enabled: true, database_backup_interval_hours: 24, database_backup_keep: 7, maintenance_enabled: true, maintenance_interval_hours: 24 }
        const { context, page, origin } = await fixture(browser, { authenticated: true, reply: (url, request) => {
          if (url.pathname === '/api/me/account') return { data: { ...admin, ui_language: 'en', ui_theme: 'dark', kids_mode_active: false } }
          if (url.pathname.startsWith('/api/settings/')) {
            if (request.method() === 'PUT' && url.pathname.endsWith('/jobs')) saved = request.postDataJSON()
            return { data: url.pathname.endsWith('/jobs') ? settings : {} }
          }
        } })
        const schedules = [
          { id: 'maintenance', enabled: true, running: false },
          ...(backup ? [{ id: 'database_backup', enabled: true, running: false, extra: { folder: '/data/backups', copies: 3, latest_bytes: 1048576, total_bytes: 3145728 } }] : []),
        ]
        await context.routeWebSocket(/\/ws\/jobs/, (socket) => socket.send(JSON.stringify({ type: 'schedules', schedules })))
        try {
          await context.addInitScript((value) => localStorage.setItem('user', JSON.stringify(value)), admin)
          await page.goto(origin + '/settings/libraries')
          await page.getByText('Cleanup and maintenance', { exact: true }).first().waitFor()
          if (!backup) {
            await page.waitForTimeout(300)
            assert.equal(await page.getByText('Database backup', { exact: true }).count(), 0)
            continue
          }
          await page.getByText(/3 copies.*\/data\/backups/).waitFor()
          await page.getByRole('button', { name: 'Configure Database backup', exact: true }).click()
          const keep = page.getByRole('dialog').getByRole('spinbutton')
          assert.equal(await keep.inputValue(), '7')
          await keep.fill('400')
          await keep.press('Enter')
          for (const until = Date.now() + 5000; !saved && Date.now() < until;) await page.waitForTimeout(50)
          assert.equal(saved?.database_backup_keep, 60)
        } finally { await context.close() }
      }
    })

    await t.test('a browser that blocks its storage still signs in', async () => {
      const { context, page, origin } = await fixture(browser)
      const errors = []
      page.on('pageerror', (error) => errors.push(error.message))
      try {
        await context.addInitScript(() => {
          for (const name of ['localStorage', 'sessionStorage']) {
            Object.defineProperty(window, name, { configurable: true, get() { throw new DOMException('The operation is insecure.', 'SecurityError') } })
          }
        })
        await page.goto(origin + '/login')
        await signIn(page)
        await page.waitForURL(origin + '/')
        await page.getByRole('button', { name: 'User', exact: true }).waitFor()
        assert.deepEqual(errors, [])
      } finally { await context.close() }
    })

    await t.test('rows keep their text readable on a phone', async () => {
      const path = '/media/films/The Lighthouse Keepers Daughter (2019)/The.Lighthouse.Keepers.Daughter.2019.2160p.mkv'
      const at = '2026-12-28T19:40:00Z'
      const tracks = [{ media_file_id: 'track-1', track_title: 'The Long Way Around the Harbour', artist: 'Nora Feld', album_title: 'Blue Hour', album_id: 'album', duration_seconds: 200 }]
      const ghosts = [{ id: 'ghost', title: 'Lanterns over the River', artist: 'Nora Feld', album: 'Night Ferry', source: 'spotify', position: 1 }]
      const { context, page, origin } = await fixture(browser, { authenticated: true, width: 390, reply: (url) => {
        if (url.pathname === '/api/me/account') return { data: { ...user, is_admin: true, ui_language: 'en', ui_theme: 'dark', kids_mode_active: false } }
        if (url.pathname === '/api/admin/users') return { data: { users: [{ id: 'long', username: 'grandmother.at.the.lake', email: 'lake@example.test', is_admin: true, locked: true, two_factor_enabled: true, auth_provider: 'ldap', created_at: at }] } }
        if (url.pathname === '/api/playlists') return { data: { playlists: [{ id: 'road', name: 'Road trip', owner: true }] } }
        if (url.pathname === '/api/playlists/road') return { data: { tracks, ghost_tracks: ghosts } }
      } })
      const width = (locator) => locator.evaluate((element) => element.getBoundingClientRect().width)
      try {
        await context.addInitScript((value) => localStorage.setItem('user', JSON.stringify(value)), { ...user, is_admin: true })
        await context.routeWebSocket(/\/ws\/jobs/, (socket) => socket.send(JSON.stringify({ type: 'snapshot', jobs: [
          { id: 'scan', library_id: 'films', library_name: 'Films', job_type: 'scan', status: 'running', progress: 42, current_item: path, created_at: at, updated_at: at, started_at: at },
        ] })))
        await page.goto(origin + '/settings/insights')
        await page.getByRole('button', { name: 'Library activity', exact: true }).click()
        const file = page.locator('main').getByText(path, { exact: true })
        await file.waitFor()
        assert.ok(await width(file) >= 160, `the file of a running scan gets ${await width(file)} px`)

        await page.goto(origin + '/settings/users')
        await page.getByText('grandmother.at.the.lake', { exact: true }).waitFor()
        for (const badge of ['Admin', 'Locked', '2FA', 'Directory']) {
          const shown = await page.locator('main').getByText(badge, { exact: true }).evaluate((element) => {
            const box = element.getBoundingClientRect()
            return element.contains(document.elementFromPoint(box.right - 2, box.top + box.height / 2))
          })
          assert.ok(shown, `the ${badge} badge is in sight`)
        }

        await page.goto(origin + '/playlists?id=road')
        await page.getByRole('button', { name: 'More', exact: true }).click()
        await page.getByText('Edit', { exact: true }).filter({ visible: true }).click()
        for (const title of [tracks[0].track_title, ghosts[0].title]) {
          const shown = await width(page.getByText(title, { exact: true }))
          assert.ok(shown >= 140, `"${title}" gets ${shown} px while the playlist is edited`)
        }
      } finally { await context.close() }
    })

    await t.test('a long path in a message stays inside its frame', async () => {
      const error = `Could not read /media/films/${'The.Lighthouse.Keepers.Daughter.'.repeat(4)}mkv`
      const { context, page, origin } = await fixture(browser, { width: 390, reply: (url) => url.pathname === '/api/auth/login' ? { status: 500, data: { error } } : undefined })
      try {
        await page.goto(origin + '/login')
        await signIn(page)
        const alert = page.getByRole('alert').filter({ hasText: 'Could not read' })
        await alert.waitFor()
        assert.ok(await alert.evaluate((element) => element.scrollWidth <= element.clientWidth))
      } finally { await context.close() }
    })

    await t.test('the navigation tells a screen reader which page is open', async () => {
      const { context, page, origin } = await fixture(browser, { authenticated: true, reply: (url) => {
        if (url.pathname === '/api/libraries') return { data: [{ id: 'films', name: 'Films', library_type: 'movie' }, { id: 'music', name: 'Music', library_type: 'music' }] }
        if (url.pathname === '/api/libraries/films') return { data: { id: 'films', name: 'Films', library_type: 'movie' } }
      } })
      const current = () => page.locator('a[aria-current=page]').allInnerTexts()
      try {
        await page.goto(origin + '/libraries/detail?id=films')
        await page.getByRole('link', { name: 'Music', exact: true }).waitFor()
        assert.deepEqual(await current(), ['Films'])
        await page.getByRole('link', { name: 'Playlists', exact: true }).click()
        await page.waitForURL('**/playlists')
        assert.deepEqual(await current(), ['Playlists'])
      } finally { await context.close() }
    })

    await t.test('a failed test of the mail server is reported once and only until the settings change', async () => {
      const { context, page, origin } = await fixture(browser, { authenticated: true, reply: (url) => {
        if (url.pathname === '/api/me/account') return { data: { ...user, is_admin: true, ui_language: 'en', ui_theme: 'dark', kids_mode_active: false } }
        if (url.pathname === '/api/settings/email/test') return { status: 502, data: { error: 'The mail server refused the sender' } }
        if (url.pathname === '/api/settings/email') return { data: { enabled: true, smtp_host: 'mail.example.test', smtp_port: 587, smtp_username: 'demo', password_configured: true, from_email: 'demo@example.test', from_name: 'Demo' } }
      } })
      try {
        await context.addInitScript((value) => localStorage.setItem('user', JSON.stringify(value)), { ...user, is_admin: true })
        await page.goto(origin + '/settings/email')
        await page.getByRole('button', { name: 'Send test email', exact: true }).click()
        const message = page.getByText('The mail server refused the sender', { exact: true })
        await message.first().waitFor()
        await page.waitForTimeout(300)
        assert.equal(await message.count(), 1)
        await page.locator('input[value="demo@example.test"]').fill('sender@example.test')
        await message.waitFor({ state: 'detached', timeout: 2000 })
      } finally { await context.close() }
    })
  } finally { await browser.close() }
})
