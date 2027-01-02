// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Browser regressions for scan results, silent refreshes, failed loads and the admin controls around them

import assert from 'node:assert/strict'
import test from 'node:test'

const web = process.env.MATINEE_TEST_WEB_URL
const playwright = process.env.MATINEE_TEST_PLAYWRIGHT
const browserName = process.env.MATINEE_TEST_BROWSER || 'chromium'
const user = { id: '12345678-1234-4234-8234-123456789abc', username: 'refresh-review', is_admin: true }
const token = `eyJhbGciOiJub25lIn0.${Buffer.from(JSON.stringify({ exp: 4102444800 })).toString('base64url')}.test`
const films = { id: 'films', name: 'Review films', library_type: 'movie' }
const FAILED = { status: 503, data: { error: 'unavailable' } }
const EMPTY_LISTS = ['/api/genres', '/api/playback/recent', '/api/music/recent', '/api/music/favorites', '/api/jobs', '/api/plugins', '/api/admin/plugins']

function deferred() {
  let resolve
  const promise = new Promise((done) => { resolve = done })
  return { promise, resolve }
}

async function fixture(browser, { reply, kids = false, touch = false, jobs = [], insights, logs } = {}) {
  const context = await browser.newContext({
    viewport: { width: touch ? 800 : 1440, height: 900 }, locale: 'en-US',
    ...(touch ? { hasTouch: true, isMobile: true } : {}),
  })
  const requests = []
  await context.addInitScript(({ user, token }) => {
    localStorage.setItem('token', token)
    localStorage.setItem('user', JSON.stringify(user))
  }, { user, token })
  await context.route('**/api/**', async (route) => {
    const request = route.request()
    const url = new URL(request.url())
    requests.push({ path: url.pathname, method: request.method(), body: request.postDataJSON() })
    const custom = await reply?.(url, request)
    let data = custom?.data ?? {}
    if (!custom) {
      if (url.pathname === '/api/auth/status') data = { needs_setup: false }
      else if (url.pathname === '/api/version') data = { api_version: 3 }
      else if (url.pathname === '/api/me/account') data = { ...user, ui_language: 'en', ui_theme: 'dark', kids_profile_enabled: true, kids_mode_active: kids }
      else if (url.pathname === '/api/me/asset-token') data = { token: 'assets', expires_at: '2099-01-01T00:00:00Z' }
      else if (url.pathname === '/api/libraries') data = [films]
      else if (url.pathname === '/api/libraries/films') data = films
      else if (url.pathname === '/api/media/letters') data = { letters: [] }
      else if (EMPTY_LISTS.includes(url.pathname)) data = []
      else if (url.pathname === '/api/lists') data = { lists: [] }
      else if (url.pathname === '/api/playlists') data = { playlists: [] }
    }
    await route.fulfill({ status: custom?.status ?? 200, contentType: 'application/json', body: JSON.stringify(data) })
  })
  const page = await context.newPage()
  const sockets = []
  await page.routeWebSocket(/\/api\/ws\//, (socket) => {
    if (insights && socket.url().includes('/ws/insights')) insights.forEach((message) => socket.send(JSON.stringify(message)))
    if (logs && socket.url().includes('/ws/logs')) socket.send(JSON.stringify({ type: 'snapshot', entries: logs }))
    if (!socket.url().includes('/ws/jobs')) return
    sockets.push(socket)
    socket.send(JSON.stringify({ type: 'snapshot', jobs }))
  })
  page.setDefaultTimeout(10000)
  const pushJob = (job) => sockets.forEach((socket) => socket.send(JSON.stringify({ type: 'job_update', job })))
  return { context, page, requests, pushJob }
}

const scanJob = (status, extra = {}) => ({
  id: 'scan-1', library_id: films.id, library_name: films.name, job_type: 'scan', status,
  created_at: '2026-12-01T10:00:00Z', updated_at: '2026-12-01T10:00:00Z', ...extra,
})

const alertWith = (page, text) => page.getByRole('alert').filter({ hasText: text })

test(`refreshes, failures and admin controls in ${browserName}`, { skip: !web || !playwright, timeout: 240000 }, async (t) => {
  assert.ok(['chromium', 'firefox', 'webkit'].includes(browserName))
  const engines = await import(playwright)
  const browser = await engines[browserName].launch({ headless: true, ...(browserName === 'chromium' ? { args: ['--no-sandbox'] } : {}) })
  const flow = (name, options, run) => t.test(name, async () => {
    const opened = await fixture(browser, options)
    try { await run(opened) } finally { await opened.context.close() }
  })

  try {
    let titles = ['First film']
    await flow('the end of a requested scan is told on any page and brings the new titles without a reload', {
      reply: (url, request) => {
        if (url.pathname === '/api/libraries/films/scan' && request.method() === 'POST') return { status: 202, data: { job_id: 'scan-1' } }
        if (url.pathname === '/api/media') return { data: { media: titles.map((title) => ({ id: title, title, media_type: 'movie', library_id: 'films' })), total: titles.length } }
      },
    }, async ({ page, pushJob }) => {
      await page.goto(`${web}/settings/libraries`)
      await page.locator('main').getByRole('button', { name: 'Scan', exact: true }).click()
      await page.getByText('Scan queued', { exact: true }).waitFor()
      pushJob(scanJob('running'))
      await page.locator('a[href="/libraries/detail?id=films"]').first().click()
      const first = page.locator('main a').filter({ hasText: 'First film' }).first()
      await first.waitFor()
      await first.evaluate((card) => { card.dataset.kept = 'yes' })
      titles = ['First film', 'Second film']
      pushJob(scanJob('completed', { result: { added: 1, replaced: 2, removed: 0 } }))
      await page.getByText('Scan of "Review films" finished, 1 new file, 2 replaced', { exact: true }).waitFor()
      await page.locator('main a').filter({ hasText: 'Second film' }).first().waitFor()
      assert.equal(await first.getAttribute('data-kept'), 'yes', 'the list stays on the page while it refreshes')
    })

    await flow('a scan that already waits is named as such, and a scan nobody here asked for stays quiet', {
      jobs: [scanJob('running')],
      reply: (url, request) => {
        if (url.pathname === '/api/libraries/films/scan' && request.method() === 'POST') return { status: 202, data: { job_id: 'scan-2', already_queued: true } }
        if (url.pathname === '/api/media') return { data: { media: [], total: 0 } }
      },
    }, async ({ page, pushJob }) => {
      await page.goto(`${web}/libraries/detail?id=films`)
      await page.locator('aside').first().hover()
      await page.getByRole('button', { name: 'Library actions for Review films', exact: true }).click()
      await page.getByRole('button', { name: 'Scan', exact: true }).click()
      await page.getByText('A scan of this library is already queued', { exact: true }).waitFor()
      pushJob(scanJob('completed', { result: { added: 4 } }))
      await page.waitForTimeout(500)
      assert.equal(await page.getByText(/finished, 4 new files/).count(), 0)
      pushJob(scanJob('failed', { id: 'scan-2' }))
      await page.getByText('Could not finish the scan of "Review films"', { exact: true }).waitFor()
    })

    const recentsAnswer = deferred()
    const continueAnswer = deferred()
    await flow('home shows its rows together and not one library ahead of the others while it is scanned', {
      jobs: [scanJob('running')],
      reply: async (url) => {
        if (url.pathname === '/api/libraries/films/recent') {
          await recentsAnswer.promise
          return { data: { media: [{ id: 'new', title: 'New film', media_type: 'movie' }], total: 1 } }
        }
        if (url.pathname === '/api/playback/recent') {
          await continueAnswer.promise
          return { data: [{ media_id: 'half', media_file_id: 'half-file', title: 'Half seen', media_type: 'movie', current_time_seconds: 60, duration_seconds: 600 }] }
        }
      },
    }, async ({ page }) => {
      const spinner = page.getByText('Loading libraries...', { exact: true })
      const rows = page.locator('main section')
      await page.goto(web)
      await spinner.waitFor()
      await page.waitForTimeout(700)
      assert.equal(await rows.count(), 0, 'the library being scanned has no row of its own before the page is loaded')
      recentsAnswer.resolve()
      await page.waitForTimeout(700)
      assert.equal(await rows.count(), 0, 'no row stands below the loading message')
      assert.equal(await spinner.count(), 1)
      continueAnswer.resolve()
      await page.locator('main a').filter({ hasText: 'Half seen' }).first().waitFor()
      assert.equal(await page.locator('main a').filter({ hasText: 'New film' }).count() > 0, true)
      assert.equal(await spinner.count(), 0)
    })

    let laterAnswer = null
    let recentTitle = 'New film'
    await flow('the way back to home shows the rows at once and then what changed meanwhile', {
      reply: async (url) => {
        if (url.pathname === '/api/libraries/films/recent') {
          await laterAnswer?.promise
          return { data: { media: [{ id: recentTitle, title: recentTitle, media_type: 'movie' }], total: 1 } }
        }
      },
    }, async ({ page }) => {
      await page.goto(web)
      const card = (title) => page.locator('main a').filter({ hasText: title }).first()
      await card('New film').waitFor()
      await page.locator('a[href="/watchlist"]').first().click()
      await page.waitForURL('**/watchlist')
      const later = deferred()
      laterAnswer = later
      recentTitle = 'Newer film'
      await page.evaluate(() => {
        const now = Date.now
        Date.now = () => now() + 120_000
      })
      const asked = page.waitForRequest((request) => request.url().includes('/libraries/films/recent'))
      await page.locator('a[href="/"]').first().click()
      await asked
      await card('New film').waitFor()
      assert.equal(await page.getByText('Loading libraries...', { exact: true }).count(), 0)
      later.resolve()
      await card('Newer film').waitFor()
    })

    const statusAnswer = deferred()
    await flow('the account and the libraries are asked for without waiting for the server status', {
      reply: async (url) => {
        if (url.pathname === '/api/auth/status') {
          await statusAnswer.promise
          return { data: { needs_setup: false } }
        }
      },
    }, async ({ page, requests }) => {
      await page.goto(web)
      await page.waitForTimeout(700)
      const asked = requests.map(({ path }) => path)
      for (const path of ['/api/auth/status', '/api/me/account', '/api/libraries']) assert.ok(asked.includes(path), `${path} was not asked for`)
      statusAnswer.resolve()
      await page.locator('a[href="/watchlist"]').first().waitFor()
      assert.equal(requests.filter(({ path }) => path === '/api/me/account').length, 1, 'the early answer is used')
    })

    let staleAnswer = null
    await flow('a title removed from Continue watching stays away when an older refresh answers late', {
      reply: async (url, request) => {
        if (url.pathname === '/api/libraries/films/recent') return { data: { media: [], total: 0 } }
        if (url.pathname === '/api/playback/recent' && request.method() === 'GET') {
          await staleAnswer?.promise
          return { data: [{ media_id: 'half', media_file_id: 'half-file', title: 'Half seen', media_type: 'movie', current_time_seconds: 60, duration_seconds: 600 }] }
        }
      },
    }, async ({ page }) => {
      await page.goto(web)
      const card = page.locator('main a').filter({ hasText: 'Half seen' })
      await card.first().waitFor()
      const late = deferred()
      staleAnswer = late
      const asked = page.waitForRequest((request) => request.url().includes('/playback/recent?'))
      await page.evaluate(() => {
        const now = Date.now
        Date.now = () => now() + 120_000
        window.dispatchEvent(new CustomEvent('libraryChanged'))
      })
      await asked
      await card.first().hover()
      await page.getByRole('button', { name: 'Remove from "Continue watching"', exact: true }).first().click()
      await page.getByText('Removed. Playing it again brings it back.', { exact: true }).first().waitFor()
      late.resolve()
      await page.waitForTimeout(700)
      assert.equal(await card.count(), 0)
    })

    let logs = FAILED
    await flow('a finished job shows its result, a waiting one can be cancelled and a failed log offers a retry', {
      jobs: [scanJob('pending', { id: 'waiting' }), scanJob('completed', { result: { added: 2, failed: 1, unused: 0 } })],
      reply: (url, request) => {
        if (url.pathname === '/api/libraries/films/jobs/waiting' && request.method() === 'DELETE') return { status: 202, data: { status: 'cancelled' } }
        if (url.pathname.includes('/jobs/')) return logs
        if (url.pathname === '/api/admin/server/statistics') return FAILED
      },
    }, async ({ page }) => {
      await page.goto(`${web}/settings/insights`)
      await page.getByRole('button', { name: 'Library activity', exact: true }).click()
      await page.getByText('2 new files, 1 unreadable', { exact: true }).waitFor()
      await page.getByRole('button', { name: 'Cancel job', exact: true }).click()
      await page.getByText('Job cancelled', { exact: true }).waitFor()
      const alert = alertWith(page, 'Could not load the job log')
      if (await alert.count() === 0) await page.getByRole('button', { name: 'Job log', exact: true }).last().click()
      await alert.waitFor()
      logs = { data: { logs: 'Scan finished without surprises' } }
      await alert.getByRole('button', { name: 'Retry', exact: true }).click()
      await page.getByText(/Scan finished without surprises/).waitFor()
    })

    await flow('the server log follows new lines and offers the way back only after scrolling up', {
      logs: Array.from({ length: 120 }, (_, i) => ({ timestamp: new Date(Date.UTC(2026, 11, 1, 10, 0, i)).toISOString(), level: i % 40 ? 'info' : 'error', source: 'backend', message: `line ${i}` })),
      reply: (url) => (url.pathname === '/api/admin/server/statistics' ? FAILED : undefined),
    }, async ({ page }) => {
      await page.goto(`${web}/settings/insights`)
      await page.getByRole('button', { name: 'Server logs', exact: true }).click()
      const last = page.getByText('line 119', { exact: true })
      await last.waitFor()
      const toEnd = page.getByRole('button', { name: 'To the end', exact: true })
      await page.waitForTimeout(300)
      assert.equal(await toEnd.count(), 0)
      await last.hover()
      await page.mouse.wheel(0, -600)
      await toEnd.click()
      await toEnd.waitFor({ state: 'detached' })
      await page.getByRole('combobox', { name: 'Level', exact: true }).selectOption('error')
      await page.getByText('3 lines', { exact: true }).waitFor()
    })

    let film = { id: 'film', title: 'Review film', media_type: 'movie', library_id: 'films', files: [{ id: 'film-file', duration_seconds: 600 }] }
    await flow('the whole activity row opens and closes its log, and marking log lines leaves it open', {
      jobs: ['first', 'second'].map((id) => scanJob('completed', { id, library_name: id })),
      reply: (url) => {
        if (url.pathname.includes('/jobs/')) return { data: { logs: `line one of ${url.pathname.split('/').at(-1)}\nline two`, log_entries: 2 } }
        if (url.pathname === '/api/admin/server/statistics') return FAILED
      },
    }, async ({ page }) => {
      await page.goto(`${web}/settings/insights`)
      await page.getByRole('button', { name: 'Library activity', exact: true }).click()
      const log = page.locator('main pre')
      const row = page.getByText('second', { exact: true })
      await log.getByText('line one of first').waitFor()
      await row.click()
      await log.getByText('line one of second').waitFor()
      await log.click({ position: { x: 40, y: 20 } })
      const box = await log.boundingBox()
      await page.mouse.move(box.x + 60, box.y + 20)
      await page.mouse.down()
      await page.mouse.move(box.x + 14, box.y - 20, { steps: 6 })
      await page.mouse.up()
      assert.notEqual(await page.evaluate(() => getSelection().toString()), '')
      assert.equal(await log.count(), 1)
      await row.click()
      await log.waitFor({ state: 'detached' })
      const toggle = page.getByRole('button', { name: 'Job log', exact: true }).nth(1)
      await toggle.focus()
      await page.keyboard.press('Enter')
      await log.getByText('line one of second').waitFor()
      assert.equal(await toggle.getAttribute('aria-expanded'), 'true')
    })

    await flow('saving metadata keeps the dialog and a new picture keeps what was typed', {
      reply: async (url, request) => {
        if (url.pathname === '/api/media/film') {
          await new Promise((resolve) => setTimeout(resolve, 150))
          return { data: film }
        }
        if (url.pathname === '/api/admin/media/film/metadata' && request.method() === 'PATCH') {
          film = { ...film, title: request.postDataJSON().title }
          return { data: {} }
        }
        if (url.pathname === '/api/admin/media/film/images') return { data: request.method() === 'POST' ? {} : { images: [{ url: '/api/assets?path=other.jpg', source: 'local' }] } }
        if (url.pathname === '/api/admin/media/film/metadata') return { data: { media: { ...film, tmdb_id: 603, metadata_locked: false }, matched_provider: 'tmdb', files: [], seasons: [] } }
      },
    }, async ({ page }) => {
      await page.goto(`${web}/movies/detail?id=film`)
      await page.getByRole('heading', { name: 'Review film', exact: true }).waitFor()
      await page.getByRole('button', { name: 'Edit metadata', exact: true }).click()
      const dialog = page.getByRole('dialog', { name: 'Edit metadata', exact: true })
      await dialog.getByText('Matched to TMDB 603', { exact: true }).waitFor()
      const title = dialog.getByLabel('Title', { exact: true })
      await title.fill('Renamed film')
      await dialog.getByRole('button', { name: 'Poster: Change', exact: true }).click()
      const pictures = page.getByRole('dialog', { name: 'Poster', exact: true })
      await pictures.getByRole('button', { name: 'From the media folder' }).click()
      await pictures.waitFor({ state: 'detached' })
      assert.equal(await title.inputValue(), 'Renamed film')
      await dialog.evaluate((node) => { node.dataset.kept = 'yes' })
      // The client answers a repeated read from its cache for two seconds
      await page.waitForTimeout(2100)
      await dialog.getByRole('button', { name: /^Save/ }).click()
      await page.getByText('Metadata saved', { exact: true }).waitFor()
      await page.waitForTimeout(500)
      assert.equal(await dialog.getAttribute('data-kept'), 'yes')
      assert.equal(await title.count(), 1)
      await page.locator('main h1').filter({ hasText: 'Renamed film' }).waitFor({ state: 'attached' })
    })

    const reviewed = [1, 2].map((n) => ({
      id: `open-${n}`, title: `Open ${n}`, media_type: 'movie', library_name: 'Review films', metadata_status: 'partial', metadata_locked: false,
      metadata_attempted_at: null, poster_url: null, has_poster: false, has_overview: true, file_path: `films/open-${n}.mkv`, release_date: null,
    }))
    let left = reviewed
    await flow('the metadata review opens where work is left and applying a match opens the next title', {
      reply: (url, request) => {
        if (url.pathname === '/api/admin/metadata/review') {
          const items = url.searchParams.get('status') === 'partial' ? left : []
          return { data: { items, total: items.length, counts: { unmatched: 0, partial: left.length, pending: 0 } } }
        }
        if (url.pathname.endsWith('/search')) return { data: { results: [{ id: url.searchParams.get('provider') + '-1', title: 'Right film', release_date: '1999-01-01' }] } }
        if (url.pathname === '/api/admin/media/open-1/identify' && request.method() === 'POST') left = reviewed.slice(1)
      },
    }, async ({ page, requests }) => {
      await page.goto(`${web}/settings/metadata`)
      await page.getByRole('button', { name: 'Metadata review', exact: true }).click()
      const review = page.getByRole('dialog', { name: 'Metadata review', exact: true })
      await review.getByRole('heading', { name: 'open-1.mkv', exact: true }).waitFor()
      await review.getByRole('combobox', { name: 'Metadata providers' }).selectOption('omdb')
      await page.waitForResponse((answer) => answer.url().includes('provider=omdb'))
      await review.getByRole('button', { name: 'Apply', exact: true }).click()
      await review.getByRole('heading', { name: 'open-2.mkv', exact: true }).waitFor()
      assert.equal(await review.getByText('open-1.mkv', { exact: true }).count(), 0)
      const applied = requests.find((request) => request.path.endsWith('/identify')).body
      assert.deepEqual([applied.provider, applied.external_id], ['omdb', 'omdb-1'])
    })

    const season = (number) => ({ season_number: number, episodes: [1, 2].map((n) => ({ id: `s${number}e${n}`, title: `Chapter ${number}-${n}`, episode_number: n, media_file_id: `file-${number}-${n}` })) })
    let watched = []
    let seasons = [0, 1, 2, 3].map(season)
    const series = (url) => {
      if (url.pathname === '/api/tv/show') return { data: { id: 'show', title: 'Review show', media_type: 'tv_series', library_id: 'films', seasons } }
      if (url.pathname === '/api/playback/recent') return { data: watched }
      if (url.pathname.startsWith('/api/playback/')) return { data: [] }
    }
    const shows = (page, text) => page.locator('main').getByText(text).first().waitFor()
    await flow('one click on the viewer count names who plays what, without a mouse over anything', {
      insights: [
        { type: 'insights', active_streams: 1 },
        { type: 'stats', server: { uptime_seconds: 60, active_streams: 1 }, now_playing: { entries: [{
          user_id: 'u2', username: 'anna', first_name: 'Anna', media_id: 'm1', media_file_id: 'f1', title: 'First film', file_title: '', media_type: 'movie',
          duration_seconds: 6000, position_seconds: 3000, updated_at: '2026-12-01T10:00:00Z', paused: true, device: 'Living room TV',
        }] } },
      ],
    }, async ({ page }) => {
      await page.goto(`${web}/settings/libraries`)
      const button = page.getByRole('button', { name: '1 watching' })
      await button.dispatchEvent('click')
      await page.getByText('Anna, Living room TV, paused', { exact: true }).waitFor()
      await page.getByText('50 min left', { exact: true }).waitFor()
    })

    await flow('deleting a library says what is lost, and Cancel deletes nothing', {}, async ({ page, requests }) => {
      await page.goto(`${web}/settings/libraries`)
      await page.locator('main').getByRole('button', { name: 'More', exact: true }).first().click()
      await page.getByRole('menuitem', { name: 'Delete', exact: true }).click()
      const question = page.getByRole('dialog', { name: 'Delete "Review films"?' })
      await question.getByText("Everyone's progress and watched marks are lost. Your files stay.", { exact: true }).waitFor()
      await question.getByRole('button', { name: 'Cancel', exact: true }).click()
      await question.waitFor({ state: 'detached' })
      assert.equal(requests.some((request) => request.method === 'DELETE'), false)
    })

    await flow('a series opens past its specials and a refresh leaves the chosen season alone', { reply: series }, async ({ page, pushJob }) => {
      await page.goto(`${web}/tv/detail?id=show`)
      await shows(page, /Chapter 1-1/)
      await page.getByRole('button', { name: 'Season 3', exact: true }).click()
      await shows(page, /Chapter 3-1/)
      pushJob(scanJob('running'))
      seasons = [...seasons, season(4)]
      pushJob(scanJob('completed'))
      await page.getByRole('button', { name: 'Season 4', exact: true }).waitFor()
      await shows(page, /Chapter 3-1/)
      assert.equal(await page.getByRole('button', { name: 'Season 3', exact: true }).getAttribute('aria-pressed'), 'true')
    })

    await flow('in Kids mode an administrator sees no library controls', {
      kids: true, reply: (url) => url.pathname === '/api/libraries' ? { data: [] } : undefined,
    }, async ({ page }) => {
      await page.goto(`${web}/`)
      await page.locator('aside').first().hover()
      await page.getByText('No libraries yet', { exact: true }).first().waitFor()
      assert.equal(await page.getByRole('button', { name: 'Press here to add new media libraries', exact: true }).count(), 0)
      assert.equal(await page.getByRole('button', { name: 'Add library', exact: true }).count(), 0)
      assert.equal(await page.locator('aside a[href="/settings"]').count(), 0)
    })

    await flow('Kids mode that cannot be switched on says so', {
      reply: (url) => url.pathname === '/api/me/kids/activate' ? FAILED : undefined,
    }, async ({ page }) => {
      await page.goto(`${web}/`)
      await page.getByRole('button', { name: 'User', exact: true }).click()
      await page.getByText('Activate Kids mode', { exact: true }).click()
      await page.getByText('Could not switch to Kids mode', { exact: true }).waitFor()
    })

    // Firefox has no device emulation, so it always reports a mouse
    if (browserName !== 'firefox') await flow('the library menu is visible where nothing can hover', { touch: true }, async ({ page }) => {
      await page.goto(`${web}/`)
      await page.getByRole('button', { name: 'Open navigation', exact: true }).click()
      const menu = page.getByRole('button', { name: 'Library actions for Review films', exact: true })
      await menu.waitFor()
      assert.equal(await menu.evaluate((button) => getComputedStyle(button).opacity), '1')
    })

    let librariesDown = true
    await flow('libraries that cannot be loaded are not reported as missing', {
      reply: (url) => url.pathname === '/api/libraries' && librariesDown ? FAILED : undefined,
    }, async ({ page }) => {
      await page.goto(`${web}/`)
      await alertWith(page.locator('main'), 'Could not load the home page').waitFor()
      assert.equal(await page.locator('main').getByRole('button', { name: 'Add library', exact: true }).count(), 0)
      await page.goto(`${web}/settings/libraries`)
      const failure = alertWith(page.locator('main'), 'Could not load the libraries')
      await failure.waitFor()
      assert.equal(await page.locator('main').getByText('No libraries yet', { exact: true }).count(), 0)
      await page.locator('aside').first().hover()
      const navFailure = alertWith(page.locator('aside').first(), 'Could not load the libraries')
      await navFailure.waitFor()
      librariesDown = false
      await navFailure.getByRole('button', { name: 'Retry', exact: true }).click()
      await page.locator('aside').first().getByText('Review films', { exact: true }).waitFor()
      await failure.getByRole('button', { name: 'Retry', exact: true }).click()
      await page.locator('main').getByText('Review films', { exact: true }).waitFor()
    })

    for (const { path, endpoint, key, overview, entry } of [
      { path: 'watchlist', endpoint: '/api/lists', key: 'lists', overview: 'Could not load your watchlists', entry: 'Could not load this watchlist' },
      { path: 'playlists', endpoint: '/api/playlists', key: 'playlists', overview: 'Could not load the playlists', entry: 'Could not load this playlist' },
    ]) {
      let down = true
      const collection = { id: 'review-collection', name: 'Review collection', owner: true, is_public: false, item_count: 0, track_count: 0 }
      await flow(`${path} offers a retry for its overview and for one entry`, {
        reply: (url) => {
          if (url.pathname === endpoint) return down ? FAILED : { data: { [key]: [collection] } }
          if (url.pathname === `${endpoint}/review-collection`) return down ? FAILED : { data: { items: [], playlist: collection, tracks: [], ghost_tracks: [] } }
        },
      }, async ({ page }) => {
        await page.goto(`${web}/${path}`)
        const failure = alertWith(page.locator('main'), overview)
        await failure.waitFor()
        down = false
        await failure.getByRole('button', { name: 'Retry', exact: true }).click()
        const card = page.locator('main').getByText('Review collection', { exact: true }).first()
        await card.waitFor()
        down = true
        await card.click()
        const entryFailure = alertWith(page.locator('main'), entry)
        await entryFailure.waitFor()
        down = false
        await entryFailure.getByRole('button', { name: 'Retry', exact: true }).click()
        await entryFailure.waitFor({ state: 'detached' })
        await page.getByRole('heading', { name: 'Review collection', exact: true }).waitFor()
      })
    }

    let artistsDown = true
    const songs = { id: 'songs', name: 'Review music', library_type: 'music' }
    await flow('artists that cannot be loaded offer a retry', {
      reply: (url) => {
        if (url.pathname === '/api/libraries') return { data: [songs] }
        if (url.pathname === '/api/libraries/songs') return { data: songs }
        if (url.pathname === '/api/music') return { data: { media: [], total: 0 } }
        if (url.pathname === '/api/music/artists') return artistsDown ? FAILED : { data: [{ name: 'Review artist', album_count: 1 }] }
      },
    }, async ({ page }) => {
      await page.goto(`${web}/libraries/detail?id=songs`)
      await page.getByRole('button', { name: 'Artists', exact: true }).click()
      const failure = alertWith(page.locator('main'), 'Could not load the artists')
      await failure.waitFor()
      artistsDown = false
      await failure.getByRole('button', { name: 'Retry', exact: true }).click()
      await page.locator('main .artist-grid').getByText('Review artist', { exact: true }).waitFor()
    })

    let mailDown = true
    await flow('settings that cannot be loaded offer a retry instead of loading forever', {
      reply: (url) => {
        if (mailDown && ['/api/settings/email', '/api/settings/email/queue', '/api/settings/jobs'].includes(url.pathname)) return FAILED
        if (url.pathname === '/api/settings/email') return { data: { enabled: false, smtp_host: 'mail.example.test', smtp_port: 587 } }
      },
    }, async ({ page }) => {
      await page.goto(`${web}/settings/email`)
      const form = alertWith(page.locator('main'), 'Could not load the email settings')
      const queue = alertWith(page.locator('main'), 'Could not load the mail queue')
      await form.waitFor()
      await queue.waitFor()
      await page.goto(`${web}/settings/libraries`)
      const jobs = alertWith(page.locator('main'), 'Could not load scheduled jobs')
      await jobs.waitFor()
      mailDown = false
      await jobs.getByRole('button', { name: 'Retry', exact: true }).click()
      await jobs.waitFor({ state: 'detached' })
      await page.goto(`${web}/settings/email`)
      await page.locator('main input[value="mail.example.test"]').waitFor()
    })

    let accessDown = true
    await flow('default libraries that could not be read are not shown as an empty choice', {
      reply: (url) => {
        if (url.pathname === '/api/settings/server') return accessDown ? FAILED : { data: { default_library_ids: ['films'] } }
        if (url.pathname === '/api/admin/users') return { data: { users: [{ ...user, email: 'review@example.test' }] } }
        if (url.pathname === `/api/admin/users/${user.id}/libraries`) return accessDown ? FAILED : { data: { libraries: [{ ...films, granted: true }] } }
      },
    }, async ({ page, requests }) => {
      await page.goto(`${web}/settings/users`)
      const failure = alertWith(page.locator('main'), 'Could not load the users')
      await failure.waitFor()
      accessDown = false
      await failure.getByRole('button', { name: 'Retry', exact: true }).click()
      await page.getByRole('button', { name: 'Default library permissions', exact: true }).click()
      assert.equal(await page.locator('main').getByRole('checkbox', { name: /Review films/ }).isChecked(), true)
      await page.locator('main').getByRole('button', { name: 'Users', exact: true }).click()
      accessDown = true
      await page.locator('main').getByText(user.username, { exact: false }).first().click()
      const access = alertWith(page.locator('main'), 'Could not load the libraries')
      await access.waitFor()
      accessDown = false
      await access.getByRole('button', { name: 'Retry', exact: true }).click()
      await page.locator('main').getByText('Review films', { exact: true }).waitFor()
      assert.equal(requests.some((request) => request.method === 'PUT'), false)
    })

    const slow = deferred()
    let folderDown = true
    await flow('the file browser drops a late folder and names the whole path before a deletion', {
      reply: async (url) => {
        if (url.pathname !== '/api/admin/files') return undefined
        const path = url.searchParams.get('path')
        const file = (name, dir = false) => ({ name, is_dir: dir, size: 1, modified: '2026-12-01T10:00:00Z' })
        if (path === 'slow') { await slow.promise; return { data: { root: '/media', entries: [file('late.mkv')] } } }
        if (path === 'films') return { data: { root: '/media', entries: [file('kept.mkv')] } }
        if (path === 'broken') return folderDown ? FAILED : { data: { root: '/media', entries: [file('found.mkv')] } }
        return { data: { root: '/media', entries: [file('films', true), file('slow', true), file('broken', true)] } }
      },
    }, async ({ page }) => {
      await page.goto(`${web}/settings/libraries`)
      await page.getByRole('button', { name: 'File browser', exact: true }).click()
      const browser = page.getByRole('dialog', { name: 'File browser', exact: true })
      await browser.getByText('slow', { exact: true }).click()
      await browser.getByRole('button', { name: 'Media root', exact: true }).click()
      await browser.getByText('films', { exact: true }).click()
      await browser.getByText('kept.mkv', { exact: true }).waitFor()
      const late = page.waitForResponse((answer) => answer.url().includes('path=slow'))
      slow.resolve()
      await late
      await page.waitForTimeout(200)
      assert.equal(await browser.getByText('late.mkv', { exact: true }).count(), 0)
      await browser.getByText('kept.mkv', { exact: true }).first().click()
      await browser.getByText('Write mode', { exact: true }).click()
      await browser.getByRole('button', { name: 'Delete', exact: true }).click()
      await page.getByText("Permanently delete '/media/films/kept.mkv'?", { exact: true }).waitFor()
      await page.getByRole('button', { name: 'Cancel', exact: true }).click()
      await browser.getByRole('button', { name: 'Media root', exact: true }).click()
      await browser.getByText('broken', { exact: true }).click()
      const failure = alertWith(browser, 'Could not load the folder')
      await failure.waitFor()
      assert.equal(await browser.getByText('Empty folder', { exact: true }).count(), 0)
      folderDown = false
      await failure.getByRole('button', { name: 'Retry', exact: true }).click()
      await browser.getByText('found.mkv', { exact: true }).waitFor()
    })

    await flow('an album with a missing track plays the others', {
      reply: (url, request) => {
        if (url.pathname === '/api/media/album') return { data: { id: 'album', title: 'Review album', media_type: 'music', library_id: 'music', files: [
          { id: 'gone', title: 'Gone song', track_number: 1, duration_seconds: 60, missing_since: '2026-12-01T00:00:00Z' },
          { id: 'there', title: 'Kept song', track_number: 2, duration_seconds: 60 },
        ] } }
        if (url.pathname.startsWith('/api/playback/')) return { data: request.method() === 'GET' ? [] : {} }
        if (url.pathname === '/api/stream/sessions') return { data: { url: '/api/fixture-audio', attempt_id: 'one', duration: 60, format: 'audio' } }
      },
    }, async ({ page }) => {
      await page.goto(`${web}/music/detail?id=album`)
      await page.getByRole('button', { name: 'Play album', exact: true }).click()
      await page.waitForFunction(() => localStorage.getItem('matinee.playback.queue')?.includes('there'))
      const state = await page.evaluate(() => JSON.parse(JSON.parse(localStorage.getItem('matinee.playback.queue')).queue))
      assert.deepEqual(state.queue.map((track) => track.mediaFileId), ['there'])
    })

    await flow('sharing names an account without an address by its name alone', {
      reply: (url) => {
        if (url.pathname === '/api/lists') return { data: { lists: [{ id: 'mine', name: 'My list', owner: true, item_count: 0 }] } }
        if (url.pathname === '/api/lists/mine') return { data: { items: [] } }
        if (url.pathname === '/api/lists/mine/shares') return { data: { users: [{ id: 'a', username: 'anna', shared: false }, { id: 'b', username: 'bruno', email: 'bruno@example.test', shared: true }] } }
      },
    }, async ({ page }) => {
      await page.goto(`${web}/watchlist?id=mine`)
      await page.locator('main').getByRole('button', { name: 'More', exact: true }).click()
      await page.getByRole('menuitem', { name: 'Share', exact: true }).click()
      const dialog = page.getByRole('dialog')
      await dialog.getByText('anna').first().waitFor()
      const rows = await dialog.locator('label').evaluateAll((labels) => labels.map((label) => [...label.querySelectorAll('.truncate')].map((line) => line.textContent)))
      assert.deepEqual(rows, [['anna'], ['bruno', 'bruno@example.test']])
    })

    await flow('a new account with a mailed link is created without a password', {
      reply: (url, request) => {
        if (url.pathname !== '/api/admin/users') return
        return request.method() === 'POST' ? { status: 201, data: { id: 'new', email_sent: true } } : { data: { users: [], password_links: true } }
      },
    }, async ({ page, requests }) => {
      await page.goto(`${web}/settings/users`)
      await page.getByRole('button', { name: 'Create account', exact: true }).click()
      const dialog = page.getByRole('dialog')
      await dialog.getByLabel('Username').fill('jonas')
      await dialog.getByLabel('Email', { exact: true }).fill('jonas@example.test')
      assert.equal(await dialog.locator('input[type=password]').count(), 0)
      await dialog.getByRole('button', { name: 'Create account', exact: true }).click()
      await dialog.waitFor({ state: 'detached' })
      const { body } = requests.find((request) => request.path === '/api/admin/users' && request.method === 'POST')
      assert.deepEqual([body.username, body.password, body.send_email], ['jonas', '', true])
    })

    await flow('a server that cannot mail a link asks for the password of a new account', {
      reply: (url, request) => {
        if (url.pathname !== '/api/admin/users') return
        return request.method() === 'POST' ? { status: 201, data: { id: 'new', email_sent: false } } : { data: { users: [], password_links: false } }
      },
    }, async ({ page, requests }) => {
      await page.goto(`${web}/settings/users`)
      await page.getByRole('button', { name: 'Create account', exact: true }).click()
      const dialog = page.getByRole('dialog')
      assert.equal(await dialog.getByRole('radio', { name: 'Send a link by email' }).isDisabled(), true)
      await dialog.getByLabel('Username').fill('jonas')
      await dialog.getByLabel('Email', { exact: true }).fill('jonas@example.test')
      await dialog.locator('input[type=password]').fill('first-password')
      await dialog.getByRole('button', { name: 'Create account', exact: true }).click()
      await dialog.waitFor({ state: 'detached' })
      const { body } = requests.find((request) => request.path === '/api/admin/users' && request.method === 'POST')
      assert.deepEqual([body.password, body.send_email], ['first-password', false])
    })

    let statistics = FAILED
    await flow('server statistics can be asked for again', {
      reply: (url) => {
        if (url.pathname === '/api/admin/server/statistics') return statistics
        if (url.pathname === '/api/admin/activity/user-stats') return { data: { total_watched_seconds: 5400, total_plays: 3, active_users: 1, users: [], top_movies: [], top_series: [], type_totals: { movie: 5400 } } }
      },
    }, async ({ page }) => {
      await page.goto(`${web}/settings/insights`)
      const failure = page.locator('main').getByRole('alert').filter({ has: page.getByRole('button', { name: 'Retry', exact: true }) })
      await failure.waitFor()
      statistics = { data: { libraries: [{ id: 'films', name: 'Review films', type: 'movie', media_counts: { movie: 5 }, episodes: 0, files: 5, size_bytes: 1024 }], media_free_bytes: 2048, media_total_bytes: 4096 } }
      await failure.getByRole('button', { name: 'Retry', exact: true }).click()
      await page.locator('main').getByText('5 movies', { exact: false }).waitFor()
      assert.equal(await failure.count(), 0)
    })

    let folder = [{ name: 'Old name', is_dir: true }, { name: 'film.mkv', is_dir: false, size: 5 }]
    await flow('renaming needs write mode, keeps a refused name in the field and follows the new one', {
      reply: (url, request) => {
        if (url.pathname !== '/api/admin/files') return
        if (request.method() === 'GET') return { data: { path: url.searchParams.get('path'), root: '/media', entries: folder } }
        const { path, name } = request.postDataJSON()
        if (name === 'taken.mkv') return { status: 409, data: { error: 'The name is already taken', code: 'errors.fileNameTaken' } }
        folder = folder.map((entry) => (entry.name === path ? { ...entry, name } : entry))
        return { data: { path: name } }
      },
    }, async ({ page, requests }) => {
      await page.goto(`${web}/settings/libraries`)
      await page.getByRole('button', { name: 'File browser', exact: true }).click()
      const dialog = page.getByRole('dialog', { name: 'File browser', exact: true })
      await dialog.getByRole('button', { name: /^film\.mkv/ }).click()
      const rename = dialog.getByRole('button', { name: 'Rename', exact: true })
      assert.equal(await rename.count(), 0)
      await dialog.getByText('Write mode', { exact: true }).click()
      await rename.click()
      const field = dialog.getByRole('textbox', { name: 'Name', exact: true })
      assert.equal(await field.evaluate((input) => input.value.slice(input.selectionStart, input.selectionEnd)), 'film')
      await field.press('Escape')
      await dialog.getByRole('button', { name: /^film\.mkv/ }).waitFor()
      await rename.click()
      await field.fill('taken.mkv')
      await field.press('Enter')
      await dialog.getByRole('alert').filter({ hasText: 'This name already exists in the folder' }).waitFor()
      await field.fill('taken.mp4')
      await dialog.getByText('This changes the file extension.', { exact: false }).waitFor()
      await field.fill('Film (2001).mkv')
      await rename.click()
      await dialog.getByRole('button', { name: /^Film \(2001\)\.mkv/, pressed: true }).waitFor()
      const sent = requests.filter((request) => request.method === 'PATCH' && request.path === '/api/admin/files')
      assert.deepEqual(sent.map((request) => request.body), [{ path: 'film.mkv', name: 'taken.mkv' }, { path: 'film.mkv', name: 'Film (2001).mkv' }])
    })

    let answered = deferred()
    let polls = 0
    const plugin = {
      plugin_id: 'review', name: 'Review plugin', version: '1.0.0', registry_url: '', enabled: true, status: { state: 'running' }, config: { interval: 15 },
      manifest: { config: [{ key: 'interval', label: 'Interval', type: 'number' }, { key: 'state', label: 'State', type: 'info', status_hook: 'status' }] },
    }
    await flow('a slow plugin status is asked one at a time and an emptied number is unset', {
      reply: async (url, request) => {
        if (url.pathname === '/api/admin/plugins') return { data: { plugins: [plugin] } }
        if (url.pathname.endsWith('/hook/status')) {
          polls++
          if (polls > 1) await answered.promise
          return { data: { text: 'Idle' } }
        }
        if (url.pathname === '/api/admin/plugins/review/config' && request.method() === 'PUT') return { data: { saved: true } }
      },
    }, async ({ page, requests }) => {
      await page.goto(`${web}/settings/plugins`)
      await page.getByText('Review plugin', { exact: true }).first().waitFor()
      await page.getByRole('button', { name: /Configure|Settings/ }).first().click()
      const dialog = page.getByRole('dialog')
      await dialog.getByText('Idle', { exact: true }).waitFor()
      await page.waitForTimeout(11500)
      assert.equal(polls, 2, 'the next question waits for the open one')
      answered.resolve()
      const field = dialog.getByLabel('Interval', { exact: true })
      await field.fill('')
      await field.blur()
      await page.waitForTimeout(300)
      const saved = requests.filter((request) => request.method === 'PUT' && request.path.endsWith('/config'))
      assert.deepEqual(saved.map((request) => request.body), [{ interval: null }])
    })
  } finally { await browser.close() }
})
