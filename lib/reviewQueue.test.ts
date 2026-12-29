// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Tests of the way through the metadata review

import assert from 'node:assert/strict'
import test from 'node:test'
import { fileNameOf, firstFilled, folderOf, openAfter } from '@/lib/reviewQueue'

const list = (...ids: string[]) => ids.map((id) => ({ id }))

test('a matched title hands over to the one below it, and the last one to the one above', () => {
  assert.equal(openAfter(list('a', 'b', 'c'), list('a', 'c'), 'b'), 'c')
  assert.equal(openAfter(list('a', 'b', 'c'), list('a', 'b'), 'c'), 'b')
  assert.equal(openAfter(list('a'), [], 'a'), null)
})

test('a reload keeps the open title and starts at the top when nothing was open', () => {
  assert.equal(openAfter(list('a', 'b'), list('b', 'c'), 'b'), 'b')
  assert.equal(openAfter([], list('a', 'b'), null), 'a')
  assert.equal(openAfter(list('a'), list('x', 'y'), 'a'), 'x')
})

test('the review opens on the first status that has titles', () => {
  const order = ['unmatched', 'partial', 'pending'] as const
  assert.equal(firstFilled([...order], { unmatched: 0, partial: 3, pending: 1 }), 'partial')
  assert.equal(firstFilled([...order], { unmatched: 0, partial: 0, pending: 0 }), 'unmatched')
})

test('a series is named by its folder and a title without a path by itself', () => {
  assert.equal(fileNameOf({ file_path: 'series/Dark (2017)/', title: 'Dark' }), 'Dark (2017)')
  assert.equal(folderOf({ file_path: 'films/a/a.mkv' }), 'films/a')
  assert.equal(fileNameOf({ file_path: null, title: 'Dark' }), 'Dark')
})
