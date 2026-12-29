// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Queues library scans and remembers them until their result was announced

import { api } from '@/lib/api'
import { isActiveJobStatus } from '@/lib/jobFilters'
import { scanOutcomeLabel } from '@/lib/jobLabels'
import type { LibraryJob } from '@/lib/jobsFeed'

let requested: ReadonlySet<string> = new Set()
const listeners = new Set<() => void>()

function setRequested(next: ReadonlySet<string>) {
  requested = next
  listeners.forEach((listener) => listener())
}

export function subscribeRequestedScans(listener: () => void): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export function requestedScans(): ReadonlySet<string> {
  return requested
}

// True when the library already had a scan waiting, which then answers for this request too
export async function requestLibraryScan(libraryId: string): Promise<boolean> {
  const { data } = await api.post(`/libraries/${libraryId}/scan`)
  if (data?.job_id) setRequested(new Set(requested).add(data.job_id))
  return Boolean(data?.already_queued)
}

export function takeEndedScans(jobs: LibraryJob[]): LibraryJob[] {
  const ended = jobs.filter((job) => requested.has(job.id) && !isActiveJobStatus(job.status))
  if (ended.length > 0) setRequested(new Set([...requested].filter((id) => !ended.some((job) => job.id === id))))
  return ended
}

// Null for a cancelled scan, since the cancel button already answered
export function scanEndText(
  job: LibraryJob,
  t: (key: string, vars?: Record<string, string>) => string,
): { tone: 'success' | 'error'; text: string } | null {
  const name = job.library_name ?? ''
  if (job.status === 'failed') return { tone: 'error', text: t('toast.scanNotFinished', { name }) }
  if (job.status !== 'completed') return null
  const result = scanOutcomeLabel(job, t)
  return { tone: 'success', text: result ? t('toast.scanFinishedResult', { name, result }) : t('toast.scanFinished', { name }) }
}
