// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Tests for two devices of one viewer on the same file

import assert from 'node:assert/strict'
import test from 'node:test'

import { anyonePlaying, nowPlayingRowKey, viewersLabel, type NowPlayingEntry } from '@/lib/insightsFeed'

function entry(overrides: Partial<NowPlayingEntry>): NowPlayingEntry {
  return {
    user_id: 'user-1',
    username: 'anna',
    first_name: 'Anna',
    media_id: 'media-1',
    media_file_id: 'file-1',
    title: 'Arrival',
    file_title: 'Arrival',
    media_type: 'movie',
    duration_seconds: 6960,
    position_seconds: 120,
    updated_at: '2026-08-05T20:00:00Z',
    paused: false,
    device: '',
    ...overrides,
  }
}

test('one viewer on two devices watching one file makes two rows', () => {
  const living = entry({ device: 'Living room TV', device_id: 'dev-a' })
  const phone = entry({ device: 'Phone', device_id: 'dev-b' })
  assert.notEqual(nowPlayingRowKey(living), nowPlayingRowKey(phone))
})

test('the bars stand still only when every listed viewer has paused', () => {
  assert.equal(anyonePlaying([entry({ paused: true }), entry({ paused: true })]), false)
  assert.equal(anyonePlaying([entry({ paused: true }), entry({})]), true)
  assert.equal(anyonePlaying([]), true)
})

test('an unregistered device still separates rows by its resolved name', () => {
  const chrome = entry({ device: 'Chrome on Linux' })
  const safari = entry({ device: 'Safari on macOS' })
  assert.notEqual(nowPlayingRowKey(chrome), nowPlayingRowKey(safari))
})

test('the same device stays one row across refreshes', () => {
  const before = entry({ device: 'Living room TV', device_id: 'dev-a', position_seconds: 120 })
  const after = entry({ device: 'Living room TV', device_id: 'dev-a', position_seconds: 180 })
  assert.equal(nowPlayingRowKey(before), nowPlayingRowKey(after))
})

test('the top bar tells listeners from viewers and never counts one as the other', () => {
  const t = (key: string, vars?: Record<string, string>) => (vars ? `${key}:${vars.count}` : key)
  const film = entry({})
  const album = entry({ media_type: 'music' })
  const book = entry({ media_type: 'audiobook' })
  const cases: Array<[string, NowPlayingEntry[], string]> = [
    ['one film', [film], 'topbar.watchingOne'],
    ['two films', [film, film], 'topbar.watching:2'],
    ['one album', [album], 'topbar.listeningOne'],
    ['an album and an audiobook', [album, book], 'topbar.listening:2'],
    ['a film and an album', [film, album], 'topbar.watchingOne, topbar.listeningOne'],
    ['a count that arrives before its rows', [], '3'],
  ]
  for (const [name, entries, want] of cases) assert.equal(viewersLabel(3, entries, t), want, name)
})
