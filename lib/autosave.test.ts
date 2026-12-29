// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Tests for saving settings while they are edited

import test, { mock } from 'node:test'
import assert from 'node:assert/strict'
import { createAutosave, sameValue } from '@/lib/autosave'

type Form = Record<string, unknown>

function deferred<T>() {
  let resolve!: (value: T) => void
  let reject!: (error: unknown) => void
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

function harness(answer?: (patch: Partial<Form>) => Promise<Partial<Form> | void>) {
  const calls: Partial<Form>[] = []
  const events = { settled: 0, errors: 0, rollbacks: [] as Partial<Form>[], accepted: [] as Partial<Form>[] }
  const core = createAutosave<Form>({
    save: async (patch) => {
      calls.push(patch)
      return answer ? answer(patch) : undefined
    },
    onAccept: (value) => events.accepted.push(value),
    onRollback: (value) => events.rollbacks.push(value),
    onError: () => {
      events.errors++
    },
    onSettled: () => {
      events.settled++
    },
  })
  return { core, calls, events }
}

test('an unchanged commit sends nothing', async () => {
  const { core, calls, events } = harness()
  core.reset({ a: 1 })
  core.commit({ a: 1 })
  await core.flush()
  assert.equal(calls.length, 0)
  assert.equal(events.settled, 0)
})

test('only the keys that differ from the saved copy go out', async () => {
  const { core, calls } = harness()
  core.reset({ a: 1, b: 'x' })
  core.commit({ a: 1, b: 'y' })
  await core.flush()
  assert.deepEqual(calls, [{ b: 'y' }])
})

test('lists and flat objects compare by content', async () => {
  assert.ok(sameValue([1, 2], [1, 2]))
  assert.ok(!sameValue([1, 2], [2, 1]))
  assert.ok(sameValue({ k: 'v' }, { k: 'v' }))
  assert.ok(!sameValue({ k: 'v' }, { k: 'v', extra: null }))
  assert.ok(sameValue([{ id: '1', url: 'a' }], [{ id: '1', url: 'a' }]))
  assert.ok(!sameValue([{ id: '1', url: 'a' }], [{ id: '1', url: 'b' }]))
  const { core, calls } = harness()
  core.reset({ list: [1, 2], map: { k: 'v' } })
  core.commit({ list: [1, 2], map: { k: 'v' } })
  await core.flush()
  assert.equal(calls.length, 0)
})

test('commits inside the debounce window collapse into one save', async () => {
  mock.timers.enable({ apis: ['setTimeout'] })
  try {
    const { core, calls, events } = harness()
    core.reset({ order: [1, 2, 3] })
    core.commit({ order: [2, 1, 3] }, 500)
    mock.timers.tick(200)
    core.commit({ order: [3, 2, 1] }, 500)
    mock.timers.tick(499)
    assert.equal(calls.length, 0)
    mock.timers.tick(1)
    await core.flush()
    assert.deepEqual(calls, [{ order: [3, 2, 1] }])
    assert.equal(events.settled, 1)
  } finally {
    mock.timers.reset()
  }
})

test('edits made during a save go out afterwards, once', async () => {
  const first = deferred<void>()
  const { core, calls, events } = harness(() => (calls.length === 1 ? first.promise : Promise.resolve()))
  core.reset({ x: 0 })
  core.commit({ x: 1 })
  const running = core.flush()
  core.commit({ x: 2 })
  core.commit({ x: 3 })
  first.resolve()
  await running
  await core.flush()
  assert.deepEqual(calls, [{ x: 1 }, { x: 3 }])
  assert.equal(events.settled, 1)
})

test('toggling back to the saved value before the save lands sends nothing more', async () => {
  const first = deferred<void>()
  const { core, calls, events } = harness(() => first.promise)
  core.reset({ x: false })
  core.commit({ x: true })
  const running = core.flush()
  core.commit({ x: false })
  core.commit({ x: true })
  first.resolve()
  await running
  await core.flush()
  assert.deepEqual(calls, [{ x: true }])
  assert.equal(events.settled, 1)
})

test('a failed save rolls back to the saved value and keeps the snapshot', async () => {
  const { core, calls, events } = harness(() => Promise.reject(new Error('down')))
  core.reset({ x: false })
  core.commit({ x: true })
  await core.flush()
  assert.deepEqual(events.rollbacks, [{ x: false }])
  assert.equal(events.errors, 1)
  assert.equal(events.settled, 0)
  core.commit({ x: false })
  await core.flush()
  assert.equal(calls.length, 1)
})

test('the answer of the server becomes the saved copy', async () => {
  const { core, calls, events } = harness(async () => ({ order: ['local'] }))
  core.reset({ order: ['local', 'omdb'] })
  core.commit({ order: ['local', 'omdb', 'tmdb'] })
  await core.flush()
  assert.deepEqual(events.accepted, [{ order: ['local'] }])
  core.commit({ order: ['local'] })
  await core.flush()
  assert.equal(calls.length, 1)
})
