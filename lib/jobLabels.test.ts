// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Tests for job labels and scan summaries

import assert from 'node:assert/strict'
import test from 'node:test'

import { activityDetail, fileProblemsLabel, lastScanLabel, nextScanLabel, scanOutcomeLabel, scanResultLabel, scanScopeLabel, translateJobStatus, translateJobType } from '@/lib/jobLabels'

const t = (key: string, vars?: Record<string, string>) => (vars ? `${key}:${JSON.stringify(vars)}` : key)

test('scan scope labels', async (tc) => {
  const cases = [
    { name: 'a full scan names nothing', job: { job_type: 'scan', payload: { source: 'auto' } }, want: '' },
    { name: 'one folder', job: { job_type: 'scan', payload: { paths: ['tv/Show'] } }, want: 'libraryActivity.changedFolder:{"name":"Show"}' },
    { name: 'a folder without a parent', job: { job_type: 'scan', payload: { paths: ['Show'] } }, want: 'libraryActivity.changedFolder:{"name":"Show"}' },
    { name: 'several folders', job: { job_type: 'scan', payload: { paths: ['tv/A', 'tv/B'] } }, want: 'libraryActivity.changedFolders:{"count":"2"}' },
    { name: 'other jobs name nothing', job: { job_type: 'metadata_refresh', payload: { paths: ['tv/A'] } }, want: '' },
  ]
  for (const c of cases) {
    await tc.test(c.name, () => assert.equal(scanScopeLabel(c.job, t), c.want))
  }
})

test('the scan that waits says what it will look at', async (tc) => {
  const cases = [
    { name: 'one folder', paths: ['tv/Sense8'], want: 'libraryActivity.nextFolder:{"name":"Sense8"}' },
    { name: 'several folders', paths: ['tv/A', 'tv/B', 'tv/C'], want: 'libraryActivity.nextFolders:{"count":"3"}' },
    { name: 'the whole library', paths: undefined, want: 'libraryActivity.nextLibrary' },
  ]
  for (const c of cases) {
    await tc.test(c.name, () => assert.equal(nextScanLabel({ job_type: 'scan', payload: { paths: c.paths } }, t), c.want))
  }
})

test('scan result labels', async (tc) => {
  const cases = [
    { name: 'only the numbers that are not zero, in one line', result: { added: 12, replaced: 0, removed: 1, failed: 0 },
      want: 'libraryActivity.resultAdded:{"count":"12"}, libraryActivity.resultRemovedOne' },
    { name: 'files that were a problem before are no result of this scan', result: { added: 0, failed: 0, problems: { unreadable: 7, duplicates: 26 } }, want: '' },
    { name: 'a job without numbers says nothing', result: undefined, want: '' },
    { name: 'a missing number counts as zero', result: { failed: 1 }, want: 'fileProblems.unreadableOne' },
  ]
  for (const c of cases) {
    await tc.test(c.name, () => assert.equal(scanResultLabel(c.result, t), c.want))
  }
})

test('a finished scan always says something', async (tc) => {
  const cases = [
    { name: 'nothing new', job: { status: 'completed', result: { added: 0, problems: { unreadable: 7 } } }, want: 'serverSettings.lastScanUnchanged' },
    { name: 'its numbers', job: { status: 'completed', result: { replaced: 1 } }, want: 'libraryActivity.resultReplacedOne' },
    { name: 'without numbers it claims nothing', job: { status: 'completed' }, want: '' },
    { name: 'a cancelled scan never claims that nothing is new', job: { status: 'cancelled', result: { added: 0 } }, want: '' },
  ]
  for (const c of cases) {
    await tc.test(c.name, () => assert.equal(scanOutcomeLabel(c.job, t), c.want))
  }
})

test('the files with problems of a library', async (tc) => {
  const cases = [
    { name: 'each kind with its number', problems: { unreadable: 7, duplicates: 9, unnumbered: 1 }, want: 'fileProblems.unreadable:{"count":"7"}, fileProblems.duplicates:{"count":"9"}, fileProblems.unnumberedOne' },
    { name: 'none', problems: { unreadable: 0, duplicates: 0, unnumbered: 0 }, want: '' },
    { name: 'a library that was never scanned', problems: undefined, want: '' },
  ]
  for (const c of cases) {
    await tc.test(c.name, () => assert.equal(fileProblemsLabel(c.problems, t), c.want))
  }
})

test('job status and type labels', async (tc) => {
  const cases = [
    { name: 'a paused schedule reads the translated word', got: () => translateJobStatus('paused', t), want: 'scheduledJobs.paused' },
    { name: 'an unknown status passes through', got: () => translateJobStatus('stalled', t), want: 'stalled' },
    { name: 'a known job type is translated', got: () => translateJobType('scan', t), want: 'libraryActivity.jobType.library_scan' },
    { name: 'an unknown job type starts in sentence case', got: () => translateJobType('trickplay_pregen', t), want: 'Trickplay pregen' },
  ]
  for (const c of cases) {
    await tc.test(c.name, () => assert.equal(c.got(), c.want))
  }
})

test('a library says when it was scanned last and what came of it', async (tc) => {
  const at = '2026-12-23T08:00:00Z'
  const time = (value: string) => `at ${value}`
  const cases = [
    { name: 'no scan yet', scan: undefined, want: 'serverSettings.neverScanned' },
    { name: 'the numbers of the scan', scan: { status: 'completed', finished_at: at, result: { added: 2, replaced: 0, removed: 0, failed: 0 } }, want: `serverSettings.lastScan:${JSON.stringify({ time: `at ${at}`, result: 'libraryActivity.resultAdded:{"count":"2"}' })}` },
    { name: 'a scan that found nothing new', scan: { status: 'completed', finished_at: at }, want: `serverSettings.lastScan:${JSON.stringify({ time: `at ${at}`, result: 'serverSettings.lastScanUnchanged' })}` },
    { name: 'a scan that broke off never claims a result', scan: { status: 'failed', finished_at: at, result: { added: 2, replaced: 0, removed: 0, failed: 0 } }, want: `serverSettings.lastScanFailed:${JSON.stringify({ time: `at ${at}` })}` },
  ]
  for (const c of cases) {
    await tc.test(c.name, () => assert.equal(lastScanLabel(c.scan, time, t), c.want))
  }
})

test('a row of the activities panel leads with what matters for its state', async (tc) => {
  const folder = { paths: ['tv/Show'] }
  const scope = 'LibraryActivity.changedFolder:{"name":"Show"}'
  const cases = [
    { name: 'a running scan names the title it is at', job: { job_type: 'scan', status: 'running', current_item: 'Hero', payload: folder },
      want: 'libraryActivity.jobType.library_scan, Hero' },
    { name: 'a running scan without a title names its folder', job: { job_type: 'scan', status: 'running', payload: folder },
      want: 'libraryActivity.jobType.library_scan, libraryActivity.changedFolder:{"name":"Show"}' },
    { name: 'a finished scan needs no word for scan', job: { job_type: 'scan', status: 'completed', payload: folder, result: { added: 1 } },
      want: `${scope}, libraryActivity.resultAddedOne` },
    { name: 'a finished scan without numbers still says what it was', job: { job_type: 'scan', status: 'completed' },
      want: 'LibraryActivity.jobType.library_scan' },
    { name: 'another finished job says what it was', job: { job_type: 'metadata_refresh', status: 'completed' },
      want: 'LibraryActivity.jobType.metadata_refresh' },
    { name: 'a failed scan says so first', job: { job_type: 'scan', status: 'failed', payload: folder },
      want: 'LibraryActivity.status.failed, libraryActivity.jobType.library_scan, libraryActivity.changedFolder:{"name":"Show"}' },
    { name: 'a waiting scan says so first', job: { job_type: 'scan', status: 'pending' },
      want: 'LibraryActivity.status.pending, libraryActivity.jobType.library_scan' },
  ]
  for (const c of cases) {
    await tc.test(c.name, () => assert.equal(activityDetail(c.job, t), c.want))
  }
})
