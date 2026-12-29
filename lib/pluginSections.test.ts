// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// The rows each section of a plugin dialog holds

import assert from 'node:assert/strict'
import test from 'node:test'
import { configSections } from '@/lib/pluginSections'

const row = (key: string, type = 'text') => ({ key, type })
const shape = (...fields: { key: string; type: string }[]) => configSections(fields).map(({ head, rows }) => [head?.key ?? null, rows.map((field) => field.key)])

test('a plugin without sections keeps all its rows in one group without a heading', () => {
  assert.deepEqual(shape(row('url'), row('token')), [[null, ['url', 'token']]])
  assert.deepEqual(shape(), [])
})

test('each section takes the rows up to the next one, and rows in front of the first keep their place', () => {
  assert.deepEqual(shape(row('url'), row('_a', 'section'), row('x'), row('y'), row('_b', 'section'), row('z')), [
    [null, ['url']],
    ['_a', ['x', 'y']],
    ['_b', ['z']],
  ])
  assert.deepEqual(shape(row('_a', 'section'), row('x')), [['_a', ['x']]])
})
