// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Tests for the font variables, which only work on the html element
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { test } from 'node:test'

const read = (rel) => fs.readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8')

test('every font variable a root theme token reads is set on the html element', () => {
  const theme = read('app/globals.css').match(/@theme \{([\s\S]*?)\n\}/)?.[1] ?? ''
  const referenced = [...theme.matchAll(/--font-[\w-]+:\s*var\((--[\w-]+)\)/g)].map((m) => m[1])
  assert.ok(referenced.includes('--font-app'))

  const layout = read('app/layout.tsx')
  const fonts = new Map([...layout.matchAll(/const (\w+) = localFont\(\{[\s\S]*?variable: '(--[\w-]+)'/g)].map((m) => [m[2], m[1]]))
  const html = layout.match(/<html[^>]*className=\{([^}]*(?:\}[^>}]*)*)\}/)?.[1] ?? ''
  for (const variable of referenced) {
    const font = fonts.get(variable)
    assert.ok(font, `${variable} comes from no localFont`)
    assert.ok(html.includes(`${font}.variable`), `${variable} is not set on the html element`)
  }
})
