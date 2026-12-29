// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Tests for search answers that arrive out of order

import assert from 'node:assert/strict'
import test from 'node:test'

import { createDebouncedSearch, type SearchState } from '@/lib/useDebouncedSearch'

function harness() {
  const pending = new Map<string, PromiseWithResolvers<string[]>>()
  const calls: string[] = []
  let state: SearchState<string[]> | null = null
  const core = createDebouncedSearch<string[]>({
    search: (term) => {
      calls.push(term)
      const answer = Promise.withResolvers<string[]>()
      pending.set(term, answer)
      return answer.promise
    },
    empty: [],
    minChars: 2,
    debounceMs: 300,
    onChange: (next) => {
      state = next
    },
  })
  return { core, calls, pending, current: () => state }
}

const settle = () => new Promise((resolve) => setImmediate(resolve))

test('a slower answer to an earlier term never replaces the results of a newer one', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const { core, pending, current } = harness()
  core.update('ab')
  t.mock.timers.tick(300)
  core.update('abc')
  t.mock.timers.tick(300)
  pending.get('abc')!.resolve(['newer'])
  await settle()
  pending.get('ab')!.resolve(['older'])
  await settle()
  assert.deepEqual(current()?.results, ['newer'])
  assert.equal(current()?.loading, false)
})

test('typing inside the debounce window searches the last term only', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const { core, calls } = harness()
  core.update('ab')
  t.mock.timers.tick(200)
  core.update('abc')
  t.mock.timers.tick(300)
  assert.deepEqual(calls, ['abc'])
})

test('a term below the minimum clears the list and drops the answer still in flight', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const { core, pending, current } = harness()
  core.update('abc')
  t.mock.timers.tick(300)
  core.update('a')
  pending.get('abc')!.resolve(['late'])
  await settle()
  assert.deepEqual(current(), { results: [], loading: false, failed: false, searched: false })
})

test('a failed search reports itself and a retry asks again for the same term', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const { core, calls, pending, current } = harness()
  core.update(' abc ')
  t.mock.timers.tick(300)
  pending.get('abc')!.reject(new Error('offline'))
  await settle()
  assert.equal(current()?.failed, true)
  core.retry()
  assert.deepEqual(calls, ['abc', 'abc'])
  assert.equal(current()?.failed, false)
})
