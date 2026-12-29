// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Tests for the free space check before a download

import assert from 'node:assert/strict'
import test from 'node:test'

import { FREE_SPACE_MARGIN_BYTES, downloadFits, reservedDownloadBytes } from '@/lib/offline/downloadSpace'

const GB = 1024 * 1024 * 1024

test('a download that leaves the margin free fits, one that eats into it does not', () => {
  assert.equal(downloadFits(4 * GB, 3 * GB), true)
  assert.equal(downloadFits(4 * GB, 4 * GB - FREE_SPACE_MARGIN_BYTES), true)
  assert.equal(downloadFits(4 * GB, 4 * GB - FREE_SPACE_MARGIN_BYTES + 1), false)
  assert.equal(downloadFits(GB, 2 * GB), false)
})

test('an unknown free space or size passes rather than blocking every download', () => {
  assert.equal(downloadFits(null, 3 * GB), true)
  assert.equal(downloadFits(4 * GB, null), true)
})

test('queued and running downloads reserve what they still have to write', () => {
  const file = (mediaFileId: string, sizeBytes: number) => ({ mediaFileId, sizeBytes })
  const items = [
    { storageId: 'queued', status: 'queued', files: [], estimate: { bytes: 3 * GB, fileIds: ['a'] } },
    { storageId: 'running', status: 'downloading', files: [file('old', 5 * GB), file('b', GB)], estimate: { bytes: 4 * GB, fileIds: ['b', 'c'] } },
    { storageId: 'done', status: 'ready', files: [file('d', GB)], estimate: { bytes: 9 * GB, fileIds: ['d'] } },
    { storageId: 'failed', status: 'error', files: [], estimate: { bytes: 9 * GB, fileIds: ['e'] } },
    { storageId: 'unknown', status: 'queued', files: [] },
  ]
  const jobs = [
    { id: 'running-c', state: 'transferring', bytesDownloaded: GB },
    { id: 'running-b', state: 'completed', bytesDownloaded: GB },
    { id: 'queued-a', state: 'failed', bytesDownloaded: GB },
  ]
  assert.equal(reservedDownloadBytes(items, jobs), 3 * GB + 2 * GB, 'landed files and partial transfers are already on the disk, finished and failed items reserve nothing')
  assert.equal(reservedDownloadBytes(items, []), 3 * GB + 3 * GB)
  assert.equal(reservedDownloadBytes([{ storageId: 'over', status: 'downloading', files: [file('x', 2 * GB)], estimate: { bytes: GB, fileIds: ['x'] } }], []), 0, 'a render larger than its estimate never frees space')
})

test('a completed job not yet in the catalog counts its bytes once', () => {
  const items = [{ storageId: 's', status: 'downloading', files: [], estimate: { bytes: 2 * GB, fileIds: ['a', 'b'] } }]
  assert.equal(reservedDownloadBytes(items, [{ id: 's-a', state: 'completed', bytesDownloaded: GB }]), GB)
})
