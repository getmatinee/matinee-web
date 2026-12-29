// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Tests for playlist covers

import assert from 'node:assert/strict'
import test from 'node:test'

import { coverSelection } from '@/lib/coverMosaic'

test('a list without any artwork selects nothing', () => {
  assert.deepEqual(coverSelection(null, []), [])
  assert.deepEqual(coverSelection(null, undefined), [])
  assert.deepEqual(coverSelection(null, [null, undefined, '']), [])
})

test('a single cover fills the tile alone', () => {
  assert.deepEqual(coverSelection(null, ['/a.jpg']), ['/a.jpg'])
})

test('three distinct covers still render one cover, the first in position order', () => {
  assert.deepEqual(coverSelection(null, ['/a.jpg', '/b.jpg', '/c.jpg']), ['/a.jpg'])
})

test('four distinct covers make the mosaic in position order', () => {
  assert.deepEqual(coverSelection(null, ['/a.jpg', '/b.jpg', '/c.jpg', '/d.jpg']), [
    '/a.jpg',
    '/b.jpg',
    '/c.jpg',
    '/d.jpg',
  ])
})

test('duplicates never count toward the mosaic threshold', () => {
  assert.deepEqual(coverSelection(null, ['/a.jpg', '/b.jpg', '/a.jpg', '/b.jpg', '/c.jpg']), ['/a.jpg'])
})

test('gaps and repeats are skipped while the mosaic keeps position order', () => {
  assert.deepEqual(coverSelection(null, ['/a.jpg', null, '/a.jpg', '/b.jpg', '/c.jpg', '/d.jpg', '/e.jpg']), [
    '/a.jpg',
    '/b.jpg',
    '/c.jpg',
    '/d.jpg',
  ])
})

test('a chosen cover beats a full mosaic', () => {
  assert.deepEqual(coverSelection('/pick.jpg', ['/a.jpg', '/b.jpg', '/c.jpg', '/d.jpg']), ['/pick.jpg'])
})

test('without a chosen cover the mosaic rule decides', () => {
  assert.deepEqual(coverSelection(null, ['/a.jpg', '/b.jpg', '/c.jpg', '/d.jpg']), [
    '/a.jpg',
    '/b.jpg',
    '/c.jpg',
    '/d.jpg',
  ])
  assert.deepEqual(coverSelection('', ['/a.jpg']), ['/a.jpg'])
  assert.deepEqual(coverSelection(undefined, []), [])
})
