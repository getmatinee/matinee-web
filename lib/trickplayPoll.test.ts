// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Previews can finish long after playback starts, so one failed poll must not give them up for good

import assert from 'node:assert/strict'
import test from 'node:test'

import { pollTrickplay } from '@/lib/trickplayPoll'
import type { TrickplayManifest } from '@/lib/trickplay'

const settle = async () => {
  for (let i = 0; i < 6; i++) await Promise.resolve()
}

const refused = (status: number) => Object.assign(new Error('refused'), { response: { status } })

test('a transient failure keeps polling until the previews are ready', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] })
  let calls = 0
  const visible: number[] = []
  const stop = pollTrickplay(async () => {
    calls++
    if (calls === 1) throw refused(500)
    return calls >= 3 ? { ready: true, interval: 10, count: 42, width: 320, height: 180, columns: 5, rows: 5, url_template: '/api/trickplay/file/{index}.jpg?v=1' } : { ready: false }
  }, (manifest) => visible.push(manifest.count))
  t.after(stop)
  await settle()
  for (let i = 0; i < 2; i++) {
    t.mock.timers.tick(15000)
    await settle()
  }
  assert.deepEqual(visible, [42])
})

// The player forgets a poll that gave up, so a later stream token can start a new one
for (const status of [401, 403, 404]) {
  test(`a ${status} ends the poll and says it gave up`, async (t) => {
    t.mock.timers.enable({ apis: ['setTimeout', 'Date'] })
    let calls = 0
    let gaveUp = 0
    const stop = pollTrickplay(async () => {
      calls++
      throw refused(status)
    }, () => assert.fail('unexpected previews'), () => gaveUp++)
    t.after(stop)
    await settle()
    t.mock.timers.tick(60000)
    await settle()
    assert.equal(calls, 1)
    assert.equal(gaveUp, 1)
  })
}

test('polling ends at its deadline and says it gave up', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] })
  let calls = 0
  let gaveUp = 0
  const stop = pollTrickplay(async () => {
    calls++
    return { ready: false }
  }, () => assert.fail('unexpected previews'), () => gaveUp++)
  t.after(stop)
  await settle()
  t.mock.timers.tick(31 * 60 * 1000)
  await settle()
  const atDeadline = calls
  t.mock.timers.tick(60 * 60 * 1000)
  await settle()
  assert.equal(calls, atDeadline)
  assert.equal(gaveUp, 1)
})

test('a stopped poll ignores a late reply and aborts its request', async () => {
  let finish!: (manifest: Partial<TrickplayManifest>) => void
  let signal!: AbortSignal
  let visible = 0
  const stop = pollTrickplay((current) => {
    signal = current
    return new Promise((resolve) => {
      finish = resolve
    })
  }, () => {
    visible++
  }, () => assert.fail('a stopped poll did not give up'))
  stop()
  assert.equal(signal.aborted, true)
  finish({ ready: true, interval: 10, count: 120, width: 320, height: 180, columns: 5, rows: 5, url_template: '/api/trickplay/file/{index}.jpg?v=1' })
  await settle()
  assert.equal(visible, 0)
})

test('an answer that calls itself ready without its sheet geometry is not shown', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] })
  let visible = 0
  const stop = pollTrickplay(async () => ({ ready: true, interval: 10, count: 42 }), () => { visible++ })
  t.after(stop)
  await settle()
  assert.equal(visible, 0)
})
