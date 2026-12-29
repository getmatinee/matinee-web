// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Tests for what of a plugin config list is saved and how its entries are named

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { entryTitle, listEntries, patchEntry, savableEntries } from '@/lib/pluginList'

test('an entry is saved from its first value on, and a known one also when it is emptied', () => {
  const blank = { id: 'new', name: '', insecure: false }
  const saved = [{ id: 'old', name: 'Videos' }]
  assert.deepEqual(savableEntries([{ id: 'old', name: '' }, blank], saved), [{ id: 'old', name: '' }])
  assert.equal(savableEntries([...saved, { ...blank, url: 'http://tube' }], saved).length, 2)
})

test('a change reaches only its own entry', () => {
  const entries = [{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }]
  assert.deepEqual(patchEntry(entries, 'b', { url: 'x' }), [{ id: 'a', name: 'A' }, { id: 'b', name: 'B', url: 'x' }])
})

test('the first text field names an entry, and anything without an id is no entry', () => {
  const fields = [{ key: 'on', type: 'boolean' }, { key: 'name', type: 'text' }, { key: 'url' }]
  assert.equal(entryTitle({ id: 'a', on: true, name: ' Videos ', url: 'x' }, fields), 'Videos')
  assert.equal(entryTitle({ id: 'a', url: 'x' }, fields), '')
  assert.deepEqual(listEntries([{ id: 'a' }, { name: 'x' }, null, 'text']), [{ id: 'a' }])
  assert.deepEqual(listEntries(undefined), [])
})
