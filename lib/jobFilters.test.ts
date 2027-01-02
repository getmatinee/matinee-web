// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Tests for the job filters and the library picker

import assert from 'node:assert/strict'
import test from 'node:test'

import type { LibraryJob } from '@/lib/jobsFeed'
import { activeJobsByLibrary, activityRows, endedJobs, filterJobs, isWorking, jobLibraries, matchesJobStatus } from '@/lib/jobFilters'

function job(id: string, status: string, libraryId: string, libraryName?: string): LibraryJob {
  return {
    id,
    library_id: libraryId,
    library_name: libraryName,
    job_type: 'library_scan',
    status,
    created_at: '2026-09-01T10:00:00Z',
    updated_at: '2026-09-01T10:00:00Z',
  }
}

test('work that waits or is paused does not count as working', () => {
  const waiting = job('waiting', 'pending', 'movies')
  assert.equal(isWorking([waiting], [{ running: true, paused: true }]), false)
  assert.equal(isWorking([waiting, job('running', 'running', 'shows')], []), true)
  assert.equal(isWorking([], [{ running: false }]), false)
  assert.equal(isWorking([], [{ running: true }]), true)
})

test('the running job of a library wins over the one that waits behind it', () => {
  const waiting = job('waiting', 'pending', 'movies')
  const running = job('running', 'running', 'movies')
  const done = job('done', 'completed', 'shows')
  assert.deepEqual(activeJobsByLibrary([waiting, running, done]), { movies: running })
  assert.deepEqual(activeJobsByLibrary([running, waiting]), { movies: running })
  assert.deepEqual(activeJobsByLibrary([waiting]), { movies: waiting })
})

test('the scans of a library share one row', async (tc) => {
  const scan = (id: string, status: string, libraryId: string) => ({ ...job(id, status, libraryId), job_type: 'scan' })
  const refresh = (id: string, status: string, libraryId: string) => ({ ...job(id, status, libraryId), job_type: 'metadata_refresh' })
  const cases = [
    { name: 'the running one, with the one that waits behind it', jobs: [scan('folder', 'pending', 'tv'), scan('full', 'running', 'tv'), scan('old', 'completed', 'tv')], want: [['full', 'folder']] },
    { name: 'one that waits for its turn stands for itself', jobs: [scan('folder', 'pending', 'tv'), scan('old', 'completed', 'tv')], want: [['folder', undefined]] },
    { name: 'the last that ended, whatever came of it', jobs: [scan('new', 'failed', 'tv'), scan('old', 'completed', 'tv')], want: [['new', undefined]] },
    { name: 'each library has its own', jobs: [scan('a', 'completed', 'tv'), scan('b', 'completed', 'kids'), scan('c', 'completed', 'tv')], want: [['a', undefined], ['b', undefined]] },
    { name: 'other jobs keep theirs', jobs: [refresh('r2', 'running', 'tv'), scan('a', 'completed', 'tv'), refresh('r1', 'completed', 'tv')], want: [['r2', undefined], ['a', undefined], ['r1', undefined]] },
  ]
  for (const c of cases) {
    await tc.test(c.name, () => assert.deepEqual(activityRows(c.jobs).map((row) => [row.job.id, row.waiting?.id]), c.want))
  }
})

test('a job counts as ended once, also when it was too short to show as running', () => {
  const before = [job('a', 'running', 'movies'), job('b', 'pending', 'shows'), job('c', 'completed', 'music')]
  const now = [job('a', 'completed', 'movies'), job('b', 'running', 'shows'), job('c', 'completed', 'music'), job('short', 'completed', 'music')]
  assert.deepEqual(endedJobs(before, now).map((ended) => ended.id), ['a', 'short'])
  assert.deepEqual(endedJobs(now, now), [])
  assert.deepEqual(endedJobs([], now), [], 'the first list only tells what ended before the page opened')
})

test('a pending job counts as running', () => {
  assert.equal(matchesJobStatus('pending', 'running'), true)
  assert.equal(matchesJobStatus('running', 'running'), true)
  assert.equal(matchesJobStatus('completed', 'running'), false)
  assert.equal(matchesJobStatus('failed', 'running'), false)
})

test('cancelled and completed jobs are not failures', () => {
  assert.equal(matchesJobStatus('failed', 'failed'), true)
  assert.equal(matchesJobStatus('cancelled', 'failed'), false)
  assert.equal(matchesJobStatus('completed', 'failed'), false)
})

test('an unknown status appears only under all', () => {
  assert.equal(matchesJobStatus('paused', 'all'), true)
  assert.equal(matchesJobStatus('paused', 'running'), false)
  assert.equal(matchesJobStatus('paused', 'failed'), false)
})

test('the all library keeps every library', () => {
  const jobs = [job('1', 'running', 'a'), job('2', 'failed', 'b'), job('3', 'completed', 'c')]
  assert.deepEqual(
    filterJobs(jobs, 'all', 'all').map((j) => j.id),
    ['1', '2', '3'],
  )
  assert.deepEqual(
    filterJobs(jobs, 'running', 'all').map((j) => j.id),
    ['1'],
  )
})

test('a library id and a status narrow the list together', () => {
  const jobs = [job('1', 'running', 'a'), job('2', 'failed', 'a'), job('3', 'failed', 'b'), job('4', 'pending', 'b')]
  assert.deepEqual(
    filterJobs(jobs, 'all', 'b').map((j) => j.id),
    ['3', '4'],
  )
  assert.deepEqual(
    filterJobs(jobs, 'failed', 'a').map((j) => j.id),
    ['2'],
  )
  assert.deepEqual(filterJobs(jobs, 'running', 'a').map((j) => j.id), ['1'])
})

test('libraries are distinct, sorted by name and named by id when the name is missing', () => {
  const jobs = [
    job('1', 'running', 'zeta', 'Zeta'),
    job('2', 'failed', 'alpha', 'Alpha'),
    job('3', 'completed', 'zeta', 'Zeta'),
    job('4', 'completed', 'orphan'),
  ]
  assert.deepEqual(jobLibraries(jobs), [
    { id: 'alpha', name: 'Alpha' },
    { id: 'orphan', name: 'orphan' },
    { id: 'zeta', name: 'Zeta' },
  ])
})

test('an empty feed yields no libraries', () => {
  assert.deepEqual(jobLibraries([]), [])
})
