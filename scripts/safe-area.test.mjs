// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Browser geometry checks using the shipped stylesheet and component classes with simulated device insets

import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import test from 'node:test'
import postcss from 'postcss'
import tailwind from '@tailwindcss/postcss'
import { NATIVE_PLATFORM_SCRIPT } from '../app/nativePlatform.ts'

const playwright = process.env.MATINEE_TEST_PLAYWRIGHT
const browserName = process.env.MATINEE_TEST_BROWSER || 'chromium'
const root = fileURLToPath(new URL('..', import.meta.url))
const read = (path) => fs.readFile(new URL(`../${path}`, import.meta.url), 'utf8')

async function classes(path, marker) {
  const line = (await read(path)).split('\n').find((line) => line.includes(marker))
  const value = line?.match(/["'`]([^"'`]*)["'`]?/)?.[1]?.split('${')[0]
  assert.ok(value, `Missing ${marker} classes in ${path}`)
  return value.trim()
}

// Dialog.tsx composes its classes through cn, so the regular dialog is the base string plus the last variant and the default size
async function dialogClasses() {
  const source = await read('components/ui/Dialog.tsx')
  const frameLine = source.split('\n').find((line) => line.includes("'items-start dialog-frame'"))
  const frame = [frameLine?.match(/cn\('([^']*)'/)?.[1], frameLine?.match(/: '([^']*dialog-frame)'/)?.[1]]
  const panelBase = source.match(/className=\{cn\(\s*'(relative w-full[^']*)'/)?.[1]
  const panelVariant = source.match(/^\s*: '([^']*dialog-panel[^']*)'/m)?.[1]
  const size = source.match(/size = '(\w+)'/)?.[1]
  const sizeClass = size && source.match(new RegExp(`\\b${size}: '([^']*)'`))?.[1]
  assert.ok(frame.every(Boolean) && panelBase && panelVariant && sizeClass, 'Missing dialog classes in components/ui/Dialog.tsx')
  return { frame: frame.join(' '), panel: `${panelBase} ${panelVariant} ${sizeClass}` }
}

async function layout() {
  const [shell, header, music, expanded, top, topInner, bottom, bottomInner, locked, { frame: dialog, panel }] = await Promise.all([
    classes('components/layout/AppShell.tsx', 'className="h-screen'),
    classes('components/layout/TopBar.tsx', 'h-app-header'),
    classes('components/player/MusicPlayerBar.tsx', 'fixed bottom-0'),
    classes('components/player/NowPlayingView.tsx', 'theme-dark fixed inset-0'),
    classes('components/player/VideoPlayerModal.tsx', 'bg-gradient-to-b from-scrim-70 to-transparent'),
    classes('components/player/VideoPlayerModal.tsx', 'flex items-center justify-between px-4 md:px-6 pb-4 pt-safe-4'),
    classes('components/player/VideoPlayerModal.tsx', 'bg-gradient-to-t from-scrim-80'),
    classes('components/player/VideoPlayerModal.tsx', 'className="p-3 sm:p-4 md:p-6"'),
    classes('components/player/ControlsLockHint.tsx', 'className={`absolute top-0'),
    dialogClasses(),
  ])
  return `
    <div id="shell" class="${shell}" style="height:100dvh">
      <div style="display:flex;flex-direction:column;flex:1;min-width:0">
        <header id="header" class="${header}"><button style="height:40px">Menu</button><input aria-label="Search" style="height:40px"></header>
        <main id="main" style="flex:1">Content</main>
      </div>
    </div>
    <div id="music" class="${music}"><div style="height:64px">Music controls</div></div>
    <div id="expanded" class="${expanded}"><button>Close music</button></div>
    <div style="position:fixed;inset:0;pointer-events:none">
      <div id="top" class="${top}"><div id="topInner" class="${topInner}"><button>Back</button><button>Menu</button></div></div>
      <div id="bottom" class="${bottom}"><div class="${bottomInner}"><button id="play" style="display:block">Play</button></div></div>
      <div id="locked" class="${locked}"><button>Unlock</button></div>
    </div>
    <div id="dialog" class="${dialog}"><div id="panel" class="${panel}">
      <header style="height:60px;flex:none">Settings</header><div style="flex:1;min-height:0;overflow:auto"><div style="height:1000px">Settings content</div></div><footer style="height:60px;flex:none">Save</footer>
    </div></div>`
}

// Android passes the WebView zero env insets and the shell reports the real ones, which systemBars.ts sets inline
async function setInsets(page, platform, size, reported = true) {
  await page.evaluate(({ platform, size, script, reported }) => {
    window.Capacitor = { isNativePlatform: () => platform !== 'web', getPlatform: () => platform }
    for (const side of ['top', 'right', 'bottom', 'left']) {
      document.documentElement.style.setProperty(`--test-inset-${side}`, platform === 'android' ? '0px' : `${size[side]}px`)
      if (platform === 'android' && reported) document.documentElement.style.setProperty(`--safe-area-${side}`, `${size[side]}px`)
    }
    window.eval(script)
  }, { platform, size, script: NATIVE_PLATFORM_SCRIPT, reported })
}

test(`native safe-area layout in ${browserName}`, { skip: !playwright, timeout: 60000 }, async (t) => {
  assert.ok(['chromium', 'firefox', 'webkit'].includes(browserName))
  const engines = await import(playwright)
  const browser = await engines[browserName].launch({ headless: true, ...(browserName === 'chromium' ? { args: ['--no-sandbox'] } : {}) })
  try {
    const source = (await read('app/globals.css')).replace(/env\(safe-area-inset-(\w+), 0px\)/g, 'var(--test-inset-$1, 0px)')
    const compiled = await postcss([tailwind({ base: root, optimize: false })]).process(source, { from: root + 'app/globals.css' })
    const css = compiled.css + '\n' + await read('app/themes.css')
    const html = await layout()
    const themes = [...(await read('contexts/ThemeContext.tsx')).matchAll(/(dark|light|classic): '(#[\da-f]{6})'/gi)]
      .map(([, theme, hex]) => [theme, `rgb(${hex.slice(1).match(/../g).map((channel) => parseInt(channel, 16)).join(', ')})`])
    assert.equal(themes.length, 3)
    // The connect, sign-in, registration and password reset pages share one frame and card
    const authPages = [{
      name: 'auth frame',
      frame: await classes('components/layout/AuthFrame.tsx', 'min-h-screen'),
      card: await classes('components/layout/AuthFrame.tsx', 'relative z-10 w-full max-w-md'),
    }]
    const sizes = [
      { width: 320, height: 568, top: 0, right: 0, bottom: 0, left: 0 },
      { width: 360, height: 780, top: 32, right: 0, bottom: 24, left: 0 },
      { width: 390, height: 844, top: 47, right: 0, bottom: 34, left: 0 },
      { width: 393, height: 852, top: 59, right: 0, bottom: 34, left: 0 },
      { width: 844, height: 390, top: 0, right: 44, bottom: 21, left: 44 },
      { width: 1180, height: 820, top: 24, right: 0, bottom: 20, left: 0 },
    ]
    for (const platform of ['android', 'ios', 'web']) {
      for (const size of sizes) {
        await t.test(`${platform} ${size.width}x${size.height} keeps each inset once in every theme`, async () => {
          const page = await browser.newPage({ viewport: { width: size.width, height: size.height } })
          try {
            await page.setContent(`<style>${css}</style>${html}`)
            await setInsets(page, platform, size)
            const insets = size
            for (const [theme, color] of themes) {
              await page.evaluate((theme) => { document.documentElement.dataset.theme = theme }, theme)
              const geometry = await page.evaluate(() => {
                const result = {}
                const pixel = (value) => Math.round(value * 10) / 10
                for (const id of ['shell', 'header', 'main', 'music', 'expanded', 'top', 'topInner', 'bottom', 'play', 'locked', 'panel']) {
                  const element = document.getElementById(id)
                  const box = element.getBoundingClientRect()
                  const style = getComputedStyle(element)
                  result[id] = { x: pixel(box.x), y: pixel(box.y), right: pixel(box.right), bottom: pixel(box.bottom), height: pixel(box.height),
                    pt: parseFloat(style.paddingTop), pb: parseFloat(style.paddingBottom), pl: parseFloat(style.paddingLeft), pr: parseFloat(style.paddingRight), color: style.backgroundColor }
                }
                result.menuTop = document.querySelector('#header button').getBoundingClientRect().top
                result.footerBottom = document.querySelector('#panel footer').getBoundingClientRect().bottom
                result.width = document.documentElement.scrollWidth
                return result
              })
              assert.equal(geometry.shell.color, color, theme)
              // The top bar is 4rem below the sm breakpoint and 5rem from it, both without the inset
              const bar = size.width >= 640 ? 80 : 64
              assert.equal(geometry.header.height, bar + insets.top)
              assert.equal(geometry.header.pt, insets.top)
              assert.equal(geometry.main.y, bar + insets.top)
              assert.ok(Math.abs(geometry.menuTop - (insets.top + (bar - 40) / 2 - 0.5)) <= 1, 'toolbar is vertically centered without a second inset')
              assert.equal(geometry.header.x, insets.left)
              assert.equal(geometry.header.right, size.width - insets.right)
              assert.equal(geometry.music.pb, insets.bottom)
              assert.equal(geometry.music.height, 65 + insets.bottom)
              assert.equal(geometry.music.pl, insets.left)
              assert.equal(geometry.music.pr, insets.right)
              assert.equal(geometry.expanded.pt, insets.top)
              assert.equal(geometry.expanded.pb, insets.bottom)
              // The player bars draw their scrim to every screen edge and keep their controls inside the safe area
              for (const id of ['top', 'bottom']) {
                assert.equal(geometry[id].x, 0, `${id} scrim reaches the left edge`)
                assert.equal(geometry[id].right, size.width, `${id} scrim reaches the right edge`)
              }
              assert.equal(geometry.top.y, 0)
              assert.equal(geometry.bottom.bottom, size.height, 'bottom scrim reaches the screen bottom')
              assert.equal(geometry.topInner.pt, Math.max(16, insets.top))
              assert.equal(geometry.topInner.x, insets.left)
              assert.equal(geometry.topInner.right, size.width - insets.right)
              const spacing = size.width >= 768 ? 24 : size.width >= 640 ? 16 : 12
              // The iOS app hides the home indicator during playback, so its controls sit at the edge as Android's fullscreen ones do
              const videoBottom = platform === 'ios' ? 0 : insets.bottom
              assert.equal(geometry.play.bottom, size.height - videoBottom - spacing, 'play control keeps its spacing from the bottom edge')
              assert.equal(geometry.play.x, insets.left + spacing)
              assert.equal(geometry.locked.right, size.width - insets.right)
              assert.ok(geometry.panel.x >= insets.left)
              assert.ok(geometry.panel.right <= size.width - insets.right)
              assert.ok(geometry.footerBottom <= size.height - insets.bottom + 1)
              if (size.width < 640) {
                assert.equal(geometry.panel.pt, insets.top)
                assert.equal(geometry.panel.pb, insets.bottom)
                assert.equal(geometry.panel.height, size.height)
              }
              assert.equal(geometry.width, size.width, 'safe-area padding must not add horizontal overflow')
            }
            for (const auth of authPages) {
              await page.setContent(`<style>${css}</style><div class="${auth.frame}" style="min-height:100dvh"><div id="auth-card" class="${auth.card}">
                <input id="first" aria-label="First form control"><div style="height:1000px">Long form</div><button id="last">Last form control</button>
              </div></div>`)
              await setInsets(page, platform, size)
              await page.evaluate(() => window.scrollTo(0, 0))
              const first = await page.evaluate(() => {
                const control = document.getElementById('first').getBoundingClientRect()
                return { top: control.top, left: control.left, right: control.right, cardTop: document.getElementById('auth-card').getBoundingClientRect().top }
              })
              assert.ok(first.cardTop >= insets.top, `${auth.name} card clears the notch`)
              assert.ok(first.top >= insets.top, `${auth.name} first control clears the notch`)
              assert.ok(first.left >= insets.left && first.right <= size.width - insets.right, `${auth.name} field clears side cutouts`)
              await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight))
              const last = await page.evaluate(() => ({ bottom: document.getElementById('last').getBoundingClientRect().bottom, width: document.documentElement.scrollWidth, viewport: document.documentElement.clientWidth }))
              assert.ok(last.bottom <= size.height - insets.bottom, `${auth.name} last control can scroll above the home indicator`)
              assert.equal(last.width, last.viewport, `${auth.name} fits a narrow viewport`)
            }
          } finally { await page.close() }
        })
      }
    }
    await t.test('android phone header has no inset before the shell reports one and 64 px plus the top inset after', async () => {
      const page = await browser.newPage({ viewport: { width: 393, height: 852 } })
      try {
        await page.setContent(`<style>${css}</style>${html}`)
        const header = () => page.evaluate(() => document.getElementById('header').getBoundingClientRect().height)
        await setInsets(page, 'android', { top: 41, right: 0, bottom: 24, left: 0 }, false)
        assert.equal(await header(), 64)
        await setInsets(page, 'android', { top: 41, right: 0, bottom: 24, left: 0 })
        assert.equal(await header(), 105)
      } finally { await page.close() }
    })
  } finally { await browser.close() }
})
