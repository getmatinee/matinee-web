// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Parked and failed downloads say why instead of sitting silently in the queue, and running ones show the notification's figure

import assert from 'node:assert/strict'
import test from 'node:test'

import { downloadFailureText, downloadPhasePercent, downloadProgressLabel } from '@/lib/offline/progressLabel'

const t = (key: string) => key

test('a download parked after a retryable failure names what it waits for', () => {
  const parked = { status: 'queued' as const, progress: 40, phase: undefined, currentFileIndex: 1, totalFiles: 2 }
  assert.equal(downloadProgressLabel(t, { ...parked, reason: 'network' }), 'downloads.waitingNetwork')
  assert.equal(downloadProgressLabel(t, { ...parked, reason: 'storage_full' }), 'downloads.waitingStorage')
  assert.equal(downloadProgressLabel(t, parked), 'offline.downloading (1/2) 40%', 'a queued item without a reason still shows its progress')
  assert.equal(downloadProgressLabel(t, { ...parked, status: 'downloading', reason: 'network' }), 'offline.downloading (1/2) 40%', 'bytes flowing again outrank a stale reason')
})

test('a failed download names its reason and falls back to the native error text', () => {
  assert.equal(downloadFailureText(t, { reason: 'storage_full', lastError: 'ENOSPC' }), 'downloads.failedStorage')
  assert.equal(downloadFailureText(t, { reason: 'render_failed' }), 'downloads.failedRender')
  assert.equal(downloadFailureText(t, { lastError: 'HTTP 500' }), 'HTTP 500')
  assert.equal(downloadFailureText(t, {}), '')
})

test('the downloads page shows the same figure as the Android notification for every phase', () => {
  const notificationPercent = (jobProgress: number) => Math.round(jobProgress * 100)
  for (const jobProgress of [0, 0.22, 0.52, 0.99, 1]) {
    assert.equal(downloadPhasePercent(jobProgress), notificationPercent(jobProgress))
  }
  assert.equal(downloadPhasePercent(-0.1), 0)
  assert.equal(downloadPhasePercent(1.4), 100)
})
