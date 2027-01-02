// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Status and library predicates over the library job feed, shared by the insights panel and the scan indicators

import type { JobSchedule, LibraryJob } from '@/lib/jobsFeed'

export type JobStatusFilter = 'all' | 'running' | 'failed'

export const JOB_STATUS_FILTERS: JobStatusFilter[] = ['all', 'running', 'failed']

interface JobLibrary {
  id: string
  name: string
}

/** Pending jobs are queued behind a running one, so they count as active */
export function isActiveJobStatus(status: string): boolean {
  return status === 'running' || status === 'pending'
}

/** Running jobs win over the ones that wait behind them */
export function activeJobsByLibrary(jobs: LibraryJob[]): Record<string, LibraryJob> {
  const active: Record<string, LibraryJob> = {}
  for (const job of jobs) {
    if (!job.library_id || !isActiveJobStatus(job.status)) continue
    const known = active[job.library_id]
    if (!known || (known.status !== 'running' && job.status === 'running')) active[job.library_id] = job
  }
  return active
}

export interface ActivityRow {
  job: LibraryJob
  waiting?: LibraryJob
}

/** One row for all scans of a library, which shows the running one, else the waiting one, else the last that ended. Every other job keeps its own row */
export function activityRows(jobs: LibraryJob[]): ActivityRow[] {
  const scans = new Map<string, LibraryJob[]>()
  for (const job of jobs) {
    if (job.job_type === 'scan') scans.set(job.library_id, [...(scans.get(job.library_id) ?? []), job])
  }
  return jobs.flatMap((job) => {
    if (job.job_type !== 'scan') return [{ job }]
    const group = scans.get(job.library_id)
    if (!group) return []
    scans.delete(job.library_id)
    const running = group.find((scan) => scan.status === 'running')
    const waiting = group.find((scan) => scan.status === 'pending')
    return [running ? { job: running, waiting } : { job: waiting ?? group[0] }]
  })
}

/** Jobs that ended between two lists, a short one that never showed as active included. The first list only tells what ended before the page opened */
export function endedJobs(before: LibraryJob[], now: LibraryJob[]): LibraryJob[] {
  if (before.length === 0) return []
  const known = new Set(before.filter((job) => !isActiveJobStatus(job.status)).map((job) => job.id))
  return now.filter((job) => !isActiveJobStatus(job.status) && !known.has(job.id))
}

/** Queued jobs and paused schedules are listed as active too, but nothing moves in them */
export function isWorking(jobs: LibraryJob[], schedules: Array<Pick<JobSchedule, 'running' | 'paused'>>): boolean {
  return jobs.some((job) => job.status === 'running') || schedules.some((schedule) => schedule.running && !schedule.paused)
}

export function matchesJobStatus(status: string, filter: JobStatusFilter): boolean {
  if (filter === 'all') return true
  if (filter === 'running') return isActiveJobStatus(status)
  return status === 'failed'
}

/** The library id 'all' keeps every library */
export function filterJobs(jobs: LibraryJob[], status: JobStatusFilter, libraryId: string): LibraryJob[] {
  return jobs.filter(
    (job) => matchesJobStatus(job.status, status) && (libraryId === 'all' || job.library_id === libraryId),
  )
}

export function jobLibraries(jobs: LibraryJob[]): JobLibrary[] {
  const names = new Map<string, string>()
  for (const job of jobs) {
    if (!names.has(job.library_id)) names.set(job.library_id, job.library_name || job.library_id)
  }
  return Array.from(names, ([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name))
}
