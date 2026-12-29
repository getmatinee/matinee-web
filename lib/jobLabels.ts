// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Translates library job statuses, job types and scan results into UI labels

import type { FileProblemCounts, ScanResult } from '@/lib/jobsFeed'

type TranslateFn = (key: string, vars?: Record<string, string>) => string

const STATUS_KEYS: Record<string, string> = {
  completed: 'libraryActivity.status.completed',
  running: 'libraryActivity.status.running',
  failed: 'libraryActivity.status.failed',
  pending: 'libraryActivity.status.pending',
  cancelled: 'libraryActivity.status.cancelled',
  paused: 'scheduledJobs.paused',
}

const JOB_TYPE_KEYS: Record<string, string> = {
  scan: 'libraryActivity.jobType.library_scan',
  metadata_refresh: 'libraryActivity.jobType.metadata_refresh',
  metadata_review_retry: 'libraryActivity.jobType.metadata_review_retry',
  series_episode_refresh: 'libraryActivity.jobType.series_episode_refresh',
}

export function translateJobStatus(status: string, t: TranslateFn): string {
  const key = STATUS_KEYS[status]
  return key ? t(key) : status
}

export function translateJobType(jobType: string, t: TranslateFn): string {
  const key = JOB_TYPE_KEYS[jobType]
  if (key) return t(key)
  const words = jobType.replace(/_/g, ' ')
  return words.charAt(0).toUpperCase() + words.slice(1)
}

interface ScopedJob {
  job_type: string
  payload?: { paths?: string[] }
}

const scannedFolders = (job: ScopedJob) => (job.job_type === 'scan' ? job.payload?.paths ?? [] : [])

const folderName = (path: string) => path.slice(path.lastIndexOf('/') + 1)

// Partial scans name the folder that changed or count several, a full scan names nothing
export function scanScopeLabel(job: ScopedJob, t: TranslateFn): string {
  const folders = scannedFolders(job)
  if (folders.length === 0) return ''
  return folders.length === 1
    ? t('libraryActivity.changedFolder', { name: folderName(folders[0]) })
    : t('libraryActivity.changedFolders', { count: String(folders.length) })
}

// What a scan that waits behind the running one of its library will look at
export function nextScanLabel(job: ScopedJob, t: TranslateFn): string {
  const folders = scannedFolders(job)
  if (folders.length === 0) return t('libraryActivity.nextLibrary')
  return folders.length === 1
    ? t('libraryActivity.nextFolder', { name: folderName(folders[0]) })
    : t('libraryActivity.nextFolders', { count: String(folders.length) })
}

type CountKeys<T> = Array<[field: keyof T, one: string, many: string]>

const RESULT_KEYS: CountKeys<Omit<ScanResult, 'problems'>> = [
  ['added', 'libraryActivity.resultAddedOne', 'libraryActivity.resultAdded'],
  ['replaced', 'libraryActivity.resultReplacedOne', 'libraryActivity.resultReplaced'],
  ['removed', 'libraryActivity.resultRemovedOne', 'libraryActivity.resultRemoved'],
  ['failed', 'fileProblems.unreadableOne', 'fileProblems.unreadable'],
]

const PROBLEM_KEYS: CountKeys<FileProblemCounts> = [
  ['unreadable', 'fileProblems.unreadableOne', 'fileProblems.unreadable'],
  ['duplicates', 'fileProblems.duplicateOne', 'fileProblems.duplicates'],
  ['unnumbered', 'fileProblems.unnumberedOne', 'fileProblems.unnumbered'],
]

function countsLabel<K extends string>(keys: Array<[K, string, string]>, counts: Partial<Record<K, number>> | undefined, t: TranslateFn): string {
  return keys.flatMap(([field, one, many]) => {
    const count = counts?.[field] ?? 0
    if (count <= 0) return []
    return [count === 1 ? t(one) : t(many, { count: String(count) })]
  }).join(', ')
}

// Empty for a scan that changed nothing and for a job that carries no numbers
export function scanResultLabel(result: ScanResult | undefined, t: TranslateFn): string {
  return countsLabel(RESULT_KEYS, result, t)
}

// Finished scans always say something, unless they carry no numbers at all
export function scanOutcomeLabel(job: { status: string; result?: ScanResult }, t: TranslateFn): string {
  const outcome = scanResultLabel(job.result, t)
  return outcome || !job.result || job.status !== 'completed' ? outcome : t('serverSettings.lastScanUnchanged')
}

// Second line of a row in the activities panel. Finished jobs lead with their outcome, all others with their state
export function activityDetail(job: ScopedJob & { status: string; current_item?: string; result?: ScanResult }, t: TranslateFn): string {
  const type = translateJobType(job.job_type, t)
  const scope = scanScopeLabel(job, t)
  if (job.status === 'running') return [type, job.current_item || scope].filter(Boolean).join(', ')
  const parts = job.status === 'completed'
    ? [job.job_type === 'scan' ? '' : type, scope, scanOutcomeLabel(job, t)]
    : [translateJobStatus(job.status, t), type, scope]
  const text = parts.filter(Boolean).join(', ') || type
  return text.charAt(0).toUpperCase() + text.slice(1)
}

// Empty when no file of the library needs a person
export function fileProblemsLabel(problems: FileProblemCounts | undefined, t: TranslateFn): string {
  return countsLabel(PROBLEM_KEYS, problems, t)
}

export function lastScanLabel(
  scan: { status: string; finished_at: string; result?: ScanResult } | undefined,
  formatDateTime: (value: string) => string,
  t: TranslateFn,
): string {
  if (!scan) return t('serverSettings.neverScanned')
  const time = formatDateTime(scan.finished_at)
  if (scan.status === 'failed') return t('serverSettings.lastScanFailed', { time })
  return t('serverSettings.lastScan', { time, result: scanResultLabel(scan.result, t) || t('serverSettings.lastScanUnchanged') })
}
