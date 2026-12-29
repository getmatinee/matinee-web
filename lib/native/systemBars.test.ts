// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Checks platform ownership and ordering of native theme, fullscreen and safe-area updates

import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import test, { before } from 'node:test'

let platform = 'android'
const calls: unknown[][] = []
let run: (...args: unknown[]) => Promise<unknown> = async (...args) => { calls.push(args) }
const rootStyle = new Map<string, string>()
Object.assign(globalThis, {
  document: { documentElement: { style: { setProperty: (name: string, value: string) => rootStyle.set(name, value) } } },
  systemBarTestPlatform: () => platform,
  systemBarTestCall: (...args: unknown[]) => run(...args),
  window: { Capacitor: { isNativePlatform: () => platform !== 'web' } },
})
const hooks = registerHooks({ resolve(specifier, context, next) {
  if (specifier === '@capacitor/core' && context.parentURL?.endsWith('/systemBars.ts')) {
    return { url: 'data:text/javascript,' + encodeURIComponent(`
      export const Capacitor = { getPlatform: globalThis.systemBarTestPlatform }
      export const SystemBarsStyle = { Light: 'LIGHT', Dark: 'DARK' }
      export const SystemBars = Object.fromEntries(['hide', 'show', 'setStyle'].map(name =>
        [name, (...args) => globalThis.systemBarTestCall('SystemBars', name, ...args)]))
      export const registerPlugin = name => Object.fromEntries(['enter', 'exit', 'setColors', 'insets', 'addListener'].map(method =>
        [method, (...args) => globalThis.systemBarTestCall(name, method, ...args)]))
    `), shortCircuit: true }
  }
  return next(specifier, context)
} })
let applySystemBarTheme: typeof import('@/lib/native/systemBars')['applySystemBarTheme']
let hideSystemBars: typeof import('@/lib/native/systemBars')['hideSystemBars']
let showSystemBars: typeof import('@/lib/native/systemBars')['showSystemBars']
let holdLightSystemBarIcons: typeof import('@/lib/native/systemBars')['holdLightSystemBarIcons']
let watchSafeArea: typeof import('@/lib/native/systemBars')['watchSafeArea']
before(async () => {
  ({ applySystemBarTheme, hideSystemBars, showSystemBars, holdLightSystemBarIcons, watchSafeArea } = await import('@/lib/native/systemBars'))
  hooks.deregister()
})

test('Android has one owner for bar colors, icon appearance and fullscreen', async () => {
  platform = 'android'
  calls.length = 0
  await applySystemBarTheme('light', '#F5ECDD')
  await hideSystemBars()
  await showSystemBars()
  await applySystemBarTheme('classic', '#121621')
  await applySystemBarTheme('dark', '#131110')
  assert.deepEqual(calls, [
    ['Immersive', 'setColors', { color: '#F5ECDD', darkIcons: true }],
    ['Immersive', 'enter'],
    ['Immersive', 'exit'],
    ['Immersive', 'setColors', { color: '#121621', darkIcons: false }],
    ['Immersive', 'setColors', { color: '#131110', darkIcons: false }],
  ])
})

test('iOS themes and fullscreen use the installed SystemBars plugin', async () => {
  platform = 'ios'
  calls.length = 0
  await applySystemBarTheme('dark', '#131110')
  await hideSystemBars()
  await showSystemBars()
  await applySystemBarTheme('light', '#F5ECDD')
  await applySystemBarTheme('classic', '#121621')
  assert.deepEqual(calls, [
    ['SystemBars', 'setStyle', { style: 'DARK' }],
    ['SystemBars', 'hide'],
    ['SystemBars', 'show'],
    ['SystemBars', 'setStyle', { style: 'LIGHT' }],
    ['SystemBars', 'setStyle', { style: 'DARK' }],
  ])
})

test('browsers never send native system bar calls', async () => {
  platform = 'web'
  calls.length = 0
  await applySystemBarTheme('dark', '#131110')
  await hideSystemBars()
  await showSystemBars()
  assert.deepEqual(calls, [])
})

test('slow fullscreen entry cannot finish after its close and failures do not block later themes', async () => {
  platform = 'android'
  calls.length = 0
  let finish!: () => void
  const first = new Promise<void>((resolve) => { finish = resolve })
  const original = run
  run = async (...args) => {
    calls.push(args)
    if (args[1] === 'enter') await first
    if (args[1] === 'exit') throw new Error('Native view detached')
  }
  try {
    const entering = hideSystemBars()
    const exiting = showSystemBars()
    const theme = applySystemBarTheme('dark', '#131110')
    await new Promise<void>((resolve) => setImmediate(resolve))
    assert.deepEqual(calls, [['Immersive', 'enter']])
    finish()
    await Promise.all([entering, exiting, theme])
    assert.deepEqual(calls, [
      ['Immersive', 'enter'],
      ['Immersive', 'exit'],
      ['Immersive', 'setColors', { color: '#131110', darkIcons: false }],
    ])
  } finally {
    finish()
    run = original
  }
})

test('dark surfaces keep the status icons light until the last one closes', async () => {
  for (const [name, dark, light] of [
    ['android', ['Immersive', 'setColors', { color: '#F5ECDD', darkIcons: true }], ['Immersive', 'setColors', { color: '#F5ECDD', darkIcons: false }]],
    ['ios', ['SystemBars', 'setStyle', { style: 'LIGHT' }], ['SystemBars', 'setStyle', { style: 'DARK' }]],
  ] as const) {
    platform = name
    calls.length = 0
    await applySystemBarTheme('light', '#F5ECDD')
    const sheet = holdLightSystemBarIcons()
    const login = holdLightSystemBarIcons()
    sheet()
    sheet()
    await applySystemBarTheme('light', '#F5ECDD')
    login()
    await showSystemBars()
    assert.deepEqual(calls.filter((call) => call[1] !== 'exit' && call[1] !== 'show'), [dark, light, light, light, light, dark], name)
  }
})

test('Android safe area follows the shell and a newer event beats a slower reply', async () => {
  platform = 'android'
  calls.length = 0
  rootStyle.clear()
  let listener!: (insets: Record<string, number>) => void
  let reply!: (insets: Record<string, number>) => void
  let removed = 0
  const original = run
  run = async (...args) => {
    calls.push(args)
    if (args[1] === 'addListener') {
      listener = args[3] as typeof listener
      return { remove: async () => { removed += 1 } }
    }
    if (args[1] === 'insets') return new Promise((resolve) => { reply = resolve })
  }
  try {
    const stop = watchSafeArea()
    listener({ top: 42, right: 0, bottom: 24, left: 0 })
    reply({ top: 0, right: 0, bottom: 0, left: 0 })
    await new Promise<void>((resolve) => setImmediate(resolve))
    assert.deepEqual(Object.fromEntries(rootStyle), {
      '--safe-area-top': '42px', '--safe-area-right': '0px', '--safe-area-bottom': '24px', '--safe-area-left': '0px',
    })
    stop()
    listener({ top: 0, right: 0, bottom: 0, left: 0 })
    await new Promise<void>((resolve) => setImmediate(resolve))
    assert.equal(rootStyle.get('--safe-area-top'), '42px')
    assert.equal(removed, 1)
  } finally {
    run = original
  }
})

test('Android applies the first reply when no event came, and iOS keeps env', async () => {
  const original = run
  run = async (...args) => {
    calls.push(args)
    if (args[1] === 'insets') return { top: 31, right: 0, bottom: 48, left: 0 }
    if (args[1] === 'addListener') return { remove: async () => {} }
  }
  try {
    for (const name of ['ios', 'web', 'android']) {
      platform = name
      calls.length = 0
      rootStyle.clear()
      watchSafeArea()()
      await new Promise<void>((resolve) => setImmediate(resolve))
      if (name !== 'android') {
        assert.deepEqual(calls, [], name)
        assert.equal(rootStyle.size, 0, name)
      }
    }
    assert.equal(rootStyle.size, 0, 'a stopped watch writes nothing')
    calls.length = 0
    watchSafeArea()
    await new Promise<void>((resolve) => setImmediate(resolve))
    assert.equal(rootStyle.get('--safe-area-top'), '31px')
    assert.equal(rootStyle.get('--safe-area-bottom'), '48px')
  } finally {
    run = original
  }
})
