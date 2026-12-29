// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Tests for when progress is reported and a file counts as watched

import assert from 'node:assert/strict'
import test from 'node:test'

import { api } from '@/lib/api'
import { createProgressReporter, expiredReason, fetchLocalResumeState, resumeFromQueued, retiredReportDropped, watchedFlag } from '@/lib/playbackProgress'

test('a plain report for a retired file is dropped', () => {
  assert.equal(retiredReportDropped(false, 'file-1', 'file-1'), true)
})

test('a stopped report always passes, retired or not', () => {
  assert.equal(retiredReportDropped(true, 'file-1', 'file-1'), false)
  assert.equal(retiredReportDropped(true, 'file-1', null), false)
})

test('other files are unaffected by the retired mark', () => {
  assert.equal(retiredReportDropped(false, 'file-2', 'file-1'), false)
})

test('watched is never a client-side threshold guess', () => {
  assert.equal(watchedFlag(undefined), false)
  assert.equal(watchedFlag(true), true)
  assert.equal(watchedFlag(false), false)
})

test('a delayed expiry cannot retire a fresh playback attempt of the same file', async () => {
  const original = api.request
  let reply!: (value: unknown) => void
  api.request = (() => new Promise<unknown>((resolve) => { reply = resolve })) as typeof api.request
  try {
    const expired: string[] = []
    const reporter = createProgressReporter((fileId) => expired.push(fileId))
    const pending = reporter.save({ mediaFileId: 'file', currentTime: 120, watched: false, paused: true, stopped: false }, { force: true, minIntervalMs: 0 })
    reporter.retire('file')
    reporter.reset()
    reply({ data: { status: 'expired', reason: 'stopped' }, status: 200 })
    await pending
    assert.deepEqual(expired, [])
  } finally { api.request = original }
})

test('a superseded verdict is told apart from an administrative stop', () => {
  assert.equal(expiredReason('superseded'), 'superseded')
  assert.equal(expiredReason('stopped'), 'stopped')
  assert.equal(expiredReason(undefined), 'paused')
  assert.equal(expiredReason('ended'), 'ended')
  assert.equal(expiredReason('something else'), 'ended')
})

test('a report names the attempt the playback started under', async () => {
  const original = api.request
  const bodies: { attempt_id?: string }[] = []
  api.request = ((config: { data?: { attempt_id?: string } }) => {
    bodies.push(config.data ?? {})
    return Promise.resolve({ data: { status: 'expired', reason: 'superseded' }, status: 200 })
  }) as typeof api.request
  try {
    const expired: [string, string][] = []
    const reporter = createProgressReporter((fileId, reason) => expired.push([fileId, reason]))
    await reporter.save(
      { mediaFileId: 'file', currentTime: 42, watched: false, paused: false, stopped: false, attemptId: 'attempt-1' },
      { force: true, minIntervalMs: 0 },
    )
    assert.deepEqual(bodies.map((body) => body.attempt_id), ['attempt-1'])
    assert.deepEqual(expired, [['file', 'superseded']])
  } finally { api.request = original }
})

test('queued progress resumes where this device stopped, and a watched title restarts', () => {
  assert.deepEqual(resumeFromQueued({ current_time_seconds: 1200, watched: false }), { currentTime: 1200 })
  assert.deepEqual(resumeFromQueued({ current_time_seconds: 1200, watched: true }), { currentTime: 0 })
  assert.equal(resumeFromQueued(undefined), null)
})

test('a downloaded file gives the server only a few seconds to name the resume position', async () => {
  const original = api.request
  const timeouts: (number | undefined)[] = []
  api.request = ((config: { timeout?: number }) => {
    timeouts.push(config.timeout)
    return Promise.reject(new Error('offline'))
  }) as typeof api.request
  try {
    assert.equal(await fetchLocalResumeState('file'), null)
    assert.equal(timeouts.length, 1)
    assert.ok((timeouts[0] ?? Infinity) <= 5000)
  } finally { api.request = original }
})
