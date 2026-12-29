// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Covers each design-system rule with a failing and a passing class string
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { scanText } from './check-ui.mjs'

const rules = (source, rel = 'components/settings/Example.tsx') => scanText(source, rel).map((f) => f.rule)

test('hand-written muted text is reported outside the primitives only', () => {
  const line = '<p className="text-xs text-ink-40 mt-1">hint</p>'
  assert.deepEqual(rules(line), ['muted-size'])
  assert.deepEqual(rules(line, 'components/ui/Typography.tsx'), [])
})

test('muted text is reported in either token order and with ink steps', () => {
  assert.deepEqual(rules('<span className="text-ink-50 text-sm">a</span>'), ['muted-size'])
  assert.deepEqual(rules('<span className="text-sm text-ink-70">a</span>'), ['muted-size'])
  assert.deepEqual(rules('<span className="text-sm text-ink-80">a</span>'), [])
})

test('a muted colour alone on an icon passes', () => {
  assert.deepEqual(rules('<FiSave className="w-4 h-4 text-ink-40" />'), [])
})

test('translucent white text is reported everywhere, the ink steps are the one spelling', () => {
  assert.deepEqual(rules('<FiSave className="w-4 h-4 text-white/40" />'), ['ink-spelling'])
  assert.deepEqual(rules('<span className="hover:text-white/60">a</span>', 'components/ui/Button.tsx'), ['ink-spelling'])
  assert.deepEqual(rules('<span className="text-white">a</span>'), [])
})

test('the boxed card recipe is reported in any token order and at the control radius', () => {
  assert.deepEqual(rules('<div className="rounded-card border border-line bg-fill p-4">'), ['card-recipe'])
  assert.deepEqual(rules('<div className="bg-fill border border-line rounded-xl">'), ['card-recipe', 'radius'])
  assert.deepEqual(rules('<div className="rounded-control border border-line-subtle bg-fill-2 px-3 py-3">'), ['card-recipe'])
  assert.deepEqual(rules('<div className="rounded-card border border-line overflow-hidden">'), [])
  assert.deepEqual(rules('<div className="rounded-control bg-fill px-3">', 'components/ui/Input.tsx'), [])
})

test('a hand-rolled pill is reported, a round avatar passes', () => {
  assert.deepEqual(rules('<span className="px-3 py-1 bg-fill-2 rounded-full text-sm">'), ['chip'])
  assert.deepEqual(rules('<span className="w-9 h-9 rounded-full bg-primary-tint-20">'), [])
})

test('the serif is reported everywhere', () => {
  assert.deepEqual(rules('<h1 className="font-serif text-3xl">', 'components/ui/Typography.tsx'), ['font-serif'])
})

test('mono passes in an allowlisted file and fails elsewhere', () => {
  const line = '<pre className="font-mono text-xs">'
  assert.deepEqual(rules(line, 'components/ui/LogPane.tsx'), [])
  assert.deepEqual(rules(line, 'components/settings/MyDevicesList.tsx'), ['font-mono'])
})

test('an uppercase tracked label is reported, tracking alone passes', () => {
  assert.deepEqual(rules('<p className="text-xs uppercase tracking-widest">'), ['eyebrow'])
  assert.deepEqual(rules('<Input className="tracking-widest" />'), [])
})

test('a hand-rolled field label is reported', () => {
  assert.deepEqual(rules('<label className="block space-y-2 max-w-lg">'), ['field-recipe'])
})

test('raw radii are reported outside the primitives, pills and tokens pass', () => {
  assert.deepEqual(rules('<div className="rounded-xl p-4">'), ['radius'])
  assert.deepEqual(rules('<div className="rounded-t-xl p-4">'), ['radius'])
  assert.deepEqual(rules('<div className="rounded-full rounded-control rounded-dialog">'), [])
  assert.deepEqual(rules('<div className="rounded-xl">', 'components/ui/Dialog.tsx'), [])
})

test('findings come back in line order', () => {
  const source = ['<div className="rounded-xl">', '<p className="text-xs text-ink-40">', '<h1 className="font-serif">'].join('\n')
  assert.deepEqual(scanText(source, 'app/page.tsx').map((f) => f.line), [1, 2, 3])
})
