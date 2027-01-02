// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Tests that favourite and playlist marks stay with the account they belong to

import assert from 'node:assert/strict'
import test from 'node:test'
import { createTrackMembershipStore, resetTrackMemberships } from '@/lib/trackMembershipStore'

test('the marks of an account are gone when another one signs in', async () => {
  let answer = ['track-of-first']
  const store = createTrackMembershipStore(async () => answer)
  await store.refresh()
  assert.equal(store.has('track-of-first'), true)
  resetTrackMemberships(false)
  assert.equal(store.has('track-of-first'), false)
  assert.equal(store.getIds(), null)
  answer = ['track-of-second']
  await store.refresh()
  assert.deepEqual([...store.getIds()!], ['track-of-second'])
})

test('an answer asked for by the former account is dropped when it arrives late', async () => {
  let answer!: (ids: string[]) => void
  const store = createTrackMembershipStore(() => new Promise((resolve) => { answer = resolve }))
  const pending = store.refresh()
  resetTrackMemberships(true)
  answer(['track-of-first'])
  await pending
  assert.equal(store.getIds(), null)
})
