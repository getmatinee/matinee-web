// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Tests which libraries the overview names because their last scan failed

import assert from 'node:assert/strict'
import test from 'node:test'
import { failedScans } from '@/lib/failedScans'
import type { LibraryJob } from '@/lib/jobsFeed'

const job = (id: string, library: string, status: string, type = 'scan'): LibraryJob =>
  ({ id, library_id: library, job_type: type, status, created_at: '', updated_at: '' })

test('only the last ended scan of a library counts', () => {
  const jobs = [
    job('1', 'films', 'running'),
    job('2', 'films', 'failed'),
    job('3', 'music', 'completed'),
    job('4', 'music', 'failed'),
    job('5', 'books', 'cancelled'),
    job('6', 'books', 'failed'),
    job('7', 'books', 'failed'),
    job('8', 'series', 'failed', 'metadata_refresh'),
  ]
  assert.deepEqual(failedScans(jobs).map((entry) => entry.id), ['2', '6'])
})
