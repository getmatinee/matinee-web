// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Tests for the notice after a requested scan

import assert from 'node:assert/strict'
import test from 'node:test'

import { api } from '@/lib/api'
import type { LibraryJob } from '@/lib/jobsFeed'
import { requestLibraryScan, scanEndText, subscribeRequestedScans, takeEndedScans } from '@/lib/libraryScan'

const t = (key: string, vars?: Record<string, string>) => (vars ? `${key}:${JSON.stringify(vars)}` : key)

function scan(id: string, status: string, result?: LibraryJob['result']): LibraryJob {
  return { id, library_id: 'movies', library_name: 'Movies', job_type: 'scan', status, result, created_at: '', updated_at: '' }
}

function answerScan(t: { after: (fn: () => void) => void }, data: unknown) {
  const post = api.post
  api.post = (async () => ({ data })) as typeof api.post
  t.after(() => { api.post = post })
}

test('a scan that was requested here is announced once, when it ends', async (t) => {
  answerScan(t, { job_id: 'mine' })
  assert.equal(await requestLibraryScan('movies'), false)
  assert.deepEqual(takeEndedScans([scan('mine', 'running')]), [])
  const list = [scan('mine', 'completed'), scan('automatic', 'completed')]
  assert.deepEqual(takeEndedScans(list).map((job) => job.id), ['mine'])
  assert.deepEqual(takeEndedScans(list), [])
})

test('a scan that already waits says so and is announced too', async (t) => {
  answerScan(t, { job_id: 'waiting', already_queued: true })
  let told = 0
  t.after(subscribeRequestedScans(() => { told++ }))
  assert.equal(await requestLibraryScan('movies'), true)
  assert.equal(told, 1, 'a scan may end before its request is answered, so the announcer has to look again')
  assert.deepEqual(takeEndedScans([scan('waiting', 'failed')]).map((job) => job.id), ['waiting'])
})

test('the end of a scan reads as one sentence', async (tc) => {
  const cases = [
    { name: 'with its numbers', job: scan('a', 'completed', { added: 1, removed: 0 }),
      want: { tone: 'success', text: 'toast.scanFinishedResult:{"name":"Movies","result":"libraryActivity.resultAddedOne"}' } },
    { name: 'with nothing changed', job: scan('a', 'completed', { added: 0 }),
      want: { tone: 'success', text: 'toast.scanFinishedResult:{"name":"Movies","result":"serverSettings.lastScanUnchanged"}' } },
    { name: 'without numbers it claims nothing about changes', job: scan('a', 'completed'),
      want: { tone: 'success', text: 'toast.scanFinished:{"name":"Movies"}' } },
    { name: 'failed', job: scan('a', 'failed'), want: { tone: 'error', text: 'toast.scanNotFinished:{"name":"Movies"}' } },
    { name: 'cancelled stays quiet', job: scan('a', 'cancelled'), want: null },
  ]
  for (const c of cases) {
    await tc.test(c.name, () => assert.deepEqual(scanEndText(c.job, t), c.want))
  }
})
