// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Exercises the pre-layout native platform detection without loading the app bundle

import assert from 'node:assert/strict'
import test from 'node:test'
import { runInNewContext } from 'node:vm'
import { NATIVE_PLATFORM_SCRIPT } from '../app/nativePlatform.ts'

test('only the native bridge can select Android inset ownership before layout', () => {
  for (const [native, platform, expected] of [[true, 'android', 'android'], [true, 'ios', 'ios'], [false, 'android', undefined]]) {
    const dataset = {}
    runInNewContext(NATIVE_PLATFORM_SCRIPT, {
      window: { Capacitor: { isNativePlatform: () => native, getPlatform: () => platform } },
      document: { documentElement: { dataset } },
    })
    assert.equal(dataset.nativePlatform, expected)
  }
  const dataset = {}
  runInNewContext(NATIVE_PLATFORM_SCRIPT, { window: {}, document: { documentElement: { dataset } } })
  assert.equal(dataset.nativePlatform, undefined)
})

test('android paints its first layout with the shell insets', async () => {
  const props = {}
  const calls = []
  runInNewContext(NATIVE_PLATFORM_SCRIPT, {
    window: {
      Capacitor: {
        isNativePlatform: () => true,
        getPlatform: () => 'android',
        nativePromise: (plugin, method) => {
          calls.push(`${plugin}.${method}`)
          return Promise.resolve({ top: 41, right: 0, bottom: 24, left: 0 })
        },
      },
    },
    document: { documentElement: { dataset: {}, style: { setProperty: (name, value) => { props[name] = value } } } },
  })
  await new Promise((resolve) => setImmediate(resolve))
  assert.deepEqual(calls, ['Immersive.insets'])
  assert.deepEqual(props, { '--safe-area-top': '41px', '--safe-area-right': '0px', '--safe-area-bottom': '24px', '--safe-area-left': '0px' })
})

test('ios never asks the Android shell for insets', () => {
  let asked = false
  runInNewContext(NATIVE_PLATFORM_SCRIPT, {
    window: { Capacitor: { isNativePlatform: () => true, getPlatform: () => 'ios', nativePromise: () => { asked = true; return Promise.resolve({}) } } },
    document: { documentElement: { dataset: {}, style: { setProperty: () => {} } } },
  })
  assert.equal(asked, false)
})
