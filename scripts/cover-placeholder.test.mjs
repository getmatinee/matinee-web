// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Browser geometry checks of the cover placeholder with the shipped stylesheet and the component's own classes

import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import test from 'node:test'
import postcss from 'postcss'
import tailwind from '@tailwindcss/postcss'
import sharp from 'sharp'

const playwright = process.env.MATINEE_TEST_PLAYWRIGHT
const browserName = process.env.MATINEE_TEST_BROWSER || 'chromium'
const root = fileURLToPath(new URL('..', import.meta.url))
const read = (path) => fs.readFile(new URL(`../${path}`, import.meta.url), 'utf8')
const origin = 'http://matinee.test'

async function classes(marker) {
  const line = (await read('components/media/CoverPlaceholder.tsx')).split('\n').find((line) => line.includes(marker))
  const value = line?.match(/className="([^"]*)"/)?.[1]
  assert.ok(value, `Missing ${marker} classes in components/media/CoverPlaceholder.tsx`)
  return value
}

const COVERS = [
  { name: 'search poster', width: 36, height: 54 },
  { name: 'grid poster below the label width', width: 119, height: 178.5 },
  { name: 'grid poster at the label width', width: 120, height: 180 },
  { name: 'hero poster', width: 208, height: 312 },
  { name: 'track square', width: 40, height: 40 },
  { name: 'player bar square', width: 48, height: 48 },
  { name: 'album square', width: 224, height: 224 },
  { name: 'phone episode still', width: 112, height: 63 },
  { name: 'episode still', width: 192, height: 108 },
]

test('cover mark mask names a root-relative asset the app serves', async () => {
  const block = (await read('app/globals.css')).match(/@utility cover-mark \{([^}]*)\}/)?.[1]
  assert.ok(block, 'Missing the cover-mark utility in app/globals.css')
  const urls = [...block.matchAll(/mask-image:\s*url\(\s*['"]?([^'")\s]+)/g)].map((match) => match[1])
  assert.equal(urls.length, 2, 'cover-mark sets the prefixed and the unprefixed mask image')
  for (const url of urls) {
    assert.match(url, /^\/assets\//, `${url} would resolve against the stylesheet under /_next instead of the site root`)
    await fs.access(new URL(`../public${url}`, import.meta.url))
  }
})

test(`cover placeholder geometry in ${browserName}`,{ skip: !playwright, timeout: 60000 }, async (t) => {
  assert.ok(['chromium', 'firefox', 'webkit'].includes(browserName))
  const compiled = await postcss([tailwind({ base: root, optimize: false })]).process(await read('app/globals.css'), { from: root + 'app/globals.css' })
  const css = compiled.css + '\n' + await read('app/themes.css')
  const frame = await classes('@container')
  const label = await classes('caption')
  const picture = await fs.readFile(new URL('../public/assets/img/cover-mark.png', import.meta.url))
  const mark = await sharp(picture).metadata()
  const markAspect = mark.width / mark.height
  const covers = COVERS.map((cover, i) => `
    <div id="cover-${i}" class="bg-surface-2" style="position:relative;overflow:hidden;width:${cover.width}px;height:${cover.height}px;margin:8px">
      <span class="${frame}"><span class="cover-mark"></span><span class="${label}">No image</span></span>
    </div>`).join('')
  const html = `<!doctype html><html><head><style>${css}</style></head><body>${covers}
    <div class="theme-dark" style="margin:8px"><div id="island" class="bg-surface-2" style="position:relative;width:120px;height:120px">
      <span class="${frame}"><span class="cover-mark"></span><span class="${label}">No image</span></span>
    </div></div></body></html>`
  const engines = await import(playwright)
  const browser = await engines[browserName].launch({ headless: true, ...(browserName === 'chromium' ? { args: ['--no-sandbox'] } : {}) })
  try {
    const page = await browser.newPage({ viewport: { width: 480, height: 1600 } })
    await page.route(`${origin}/**`, (route) => new URL(route.request().url()).pathname === '/assets/img/cover-mark.png'
      ? route.fulfill({ status: 200, contentType: 'image/png', body: picture })
      : route.fulfill({ status: 200, contentType: 'text/html', body: html }))
    await page.goto(`${origin}/`)
    for (const theme of ['dark', 'light', 'classic']) {
      await page.evaluate((theme) => { document.documentElement.dataset.theme = theme }, theme)
      await t.test(`${theme} theme`, async () => {
        const measured = await page.evaluate((count) => Array.from({ length: count }, (_, i) => {
          const cover = document.getElementById(`cover-${i}`)
          const box = (el) => { const r = el.getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: r.height, right: r.right, bottom: r.bottom } }
          const markEl = cover.querySelector('.cover-mark')
          const labelEl = cover.querySelector('.caption')
          const style = getComputedStyle(markEl)
          return { cover: box(cover), mark: box(markEl), label: box(labelEl), labelShown: getComputedStyle(labelEl).display !== 'none',
            color: style.backgroundColor, opacity: style.opacity, text: getComputedStyle(document.documentElement).color }
        }), COVERS.length)
        COVERS.forEach((spec, i) => {
          const { cover, mark, label, labelShown, color, opacity, text } = measured[i]
          const shorter = Math.min(spec.width, spec.height)
          const drawn = Math.min(mark.width, mark.height * markAspect)
          assert.ok(Math.abs(drawn - 0.42 * shorter) <= 0.5, `${spec.name} mark is ${drawn} wide, not 42 percent of ${shorter}`)
          assert.ok(Math.abs(mark.x + mark.width / 2 - (cover.x + cover.width / 2)) <= 0.5, `${spec.name} mark is centred`)
          assert.ok(mark.y >= cover.y && mark.bottom <= cover.bottom, `${spec.name} mark stays inside the cover`)
          assert.equal(labelShown, spec.width >= 120, `${spec.name} label shows only from 120 px of width`)
          if (labelShown) {
            assert.ok(label.height <= 21, `${spec.name} label is one line`)
            assert.ok(label.x >= cover.x && label.right <= cover.right && label.bottom <= cover.bottom, `${spec.name} label stays inside the cover`)
            assert.ok(label.y >= mark.bottom, `${spec.name} label sits under the mark`)
          }
          assert.equal(color, text, `${spec.name} mark takes the theme text colour`)
          assert.equal(opacity, '0.34')
        })
      })
    }
    await t.test('a dark island inside the light theme tints with its own text colour', async () => {
      await page.evaluate(() => { document.documentElement.dataset.theme = 'light' })
      const colors = await page.evaluate(() => ({
        mark: getComputedStyle(document.querySelector('#island .cover-mark')).backgroundColor,
        island: getComputedStyle(document.querySelector('.theme-dark')).color,
        page: getComputedStyle(document.documentElement).color,
      }))
      assert.equal(colors.mark, colors.island)
      assert.notEqual(colors.mark, colors.page)
    })
    await t.test('the mask draws the logo rather than a solid or empty box', async () => {
      const shot = await page.locator('#cover-6').screenshot()
      const { data, info } = await sharp(shot).raw().toBuffer({ resolveWithObject: true })
      const luminance = (x, y) => { const i = (y * info.width + x) * info.channels; return data[i] + data[i + 1] + data[i + 2] }
      const ground = luminance(2, 2)
      let touched = 0
      for (let y = 0; y < info.height; y++) for (let x = 0; x < info.width; x++) if (Math.abs(luminance(x, y) - ground) > 12) touched++
      const share = touched / (info.width * info.height)
      assert.ok(share > 0.06 && share < 0.18, `logo covers ${Math.round(share * 100)} percent of the square`)
    })
  } finally { await browser.close() }
})
