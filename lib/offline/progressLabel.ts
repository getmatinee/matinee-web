// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Shared phrasing of a download's progress line for the download button, the notifications dropdown and the downloads page

import type { DownloadedItem } from '@/lib/offline/catalog'
import type { DownloadFailureReason } from '@/lib/native/backgroundDownloader'

const WAITING_KEYS: Record<DownloadFailureReason, string> = {
  network: 'downloads.waitingNetwork',
  storage_full: 'downloads.waitingStorage',
  interrupted: 'downloads.waitingResume',
  auth: 'downloads.waitingSignIn',
  server: 'downloads.waitingServer',
  render_failed: 'downloads.waitingServer',
}

const FAILED_KEYS: Record<DownloadFailureReason, string> = {
  network: 'downloads.failedNetwork',
  storage_full: 'downloads.failedStorage',
  interrupted: 'downloads.failedInterrupted',
  auth: 'downloads.failedAuth',
  server: 'downloads.failedServer',
  render_failed: 'downloads.failedRender',
}

// The figure of the running phase of the current file, the same number the Android notification shows
export function downloadPhasePercent(phaseProgress: number): number {
  return Math.round(Math.max(0, Math.min(phaseProgress, 1)) * 100)
}

// Queued items that carry a reason are parked after a retryable failure and say what they wait for instead of a progress figure
export function downloadProgressLabel(
  t: (key: string) => string,
  item: Pick<DownloadedItem, 'phase' | 'progress' | 'currentFileIndex' | 'totalFiles'> & Partial<Pick<DownloadedItem, 'status' | 'reason'>>,
): string {
  if (item.status === 'queued' && item.reason && WAITING_KEYS[item.reason]) return t(WAITING_KEYS[item.reason])
  const fileDetail =
    item.totalFiles && item.totalFiles > 1 ? ` (${item.currentFileIndex ?? 1}/${item.totalFiles})` : ''
  const phase = item.phase === 'preparing' ? t('offline.preparing') : t('offline.downloading')
  return `${phase}${fileDetail} ${Math.max(0, Math.min(item.progress ?? 0, 100))}%`
}

// Falls back to the native error text when the failure came without a reason
export function downloadFailureText(t: (key: string) => string, item: Pick<DownloadedItem, 'reason' | 'lastError'>): string {
  if (item.reason && FAILED_KEYS[item.reason]) return t(FAILED_KEYS[item.reason])
  return item.lastError ?? ''
}
