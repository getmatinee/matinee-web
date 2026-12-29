// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Tests for the phone breakpoint, which script and stylesheet share

import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import test from 'node:test'

import { phoneViewportQuery } from '@/lib/viewport'

test('script, Tailwind sm and the poster grid switch to the phone layout at the same width', async (t) => {
  const queries: string[] = []
  Object.defineProperty(globalThis, 'window', { configurable: true, value: { matchMedia: (query: string) => queries.push(query) } })
  t.after(() => Reflect.deleteProperty(globalThis, 'window'))
  phoneViewportQuery()
  const theme = await readFile(createRequire(import.meta.url).resolve('tailwindcss/theme.css'), 'utf8')
  const sm = /--breakpoint-sm:\s*([^;]+);/.exec(theme)?.[1]
  assert.equal(queries[0], `not all and (min-width: ${sm})`)
  const css = await readFile(new URL('../app/globals.css', import.meta.url), 'utf8')
  assert.match(css, new RegExp(`@media ${queries[0].replace(/[()]/g, '\\$&')} \\{\\s*\\.poster-grid \\{`))
})
