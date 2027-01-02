// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Rows of the library job feed by day, with progress and a cancel button while one waits or runs, the numbers of a finished scan and the job log folded out underneath
'use client'

import { useCallback, useEffect, useRef, useState, type MouseEvent } from 'react'
import { api } from '@/lib/api'
import { dayLabel, groupByDay, localLogTimes } from '@/lib/dayGroups'
import { formatElapsed } from '@/lib/format'
import { appendJobLog, EMPTY_JOB_LOG, type JobLogState } from '@/lib/jobLog'
import { onJobLog, type LibraryJob } from '@/lib/jobsFeed'
import { isActiveJobStatus } from '@/lib/jobFilters'
import { useDateTimeFormat, useTranslation } from '@/lib/i18n'
import { scanOutcomeLabel, scanScopeLabel, translateJobStatus, translateJobType } from '@/lib/jobLabels'
import { statusTone } from '@/lib/statusTone'
import { useToast } from '@/lib/useToast'
import { useStickToBottom } from '@/lib/useStickToBottom'
import { RetryAlert } from '@/components/ui/Alert'
import { Badge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { DisclosureButton } from '@/components/ui/Disclosure'
import { EmptyState } from '@/components/ui/EmptyState'
import { LogPane } from '@/components/ui/LogPane'
import { ProgressBar } from '@/components/ui/ProgressBar'

function JobLog({ text }: { text: string }) {
  const log = useStickToBottom<HTMLPreElement>(text)
  return (
    <LogPane ref={log.ref} onScroll={log.onScroll} className="mb-3 cursor-text">
      {text}
    </LogPane>
  )
}

export default function LibraryActivityList({ jobs, emptyText, openJobId }: { jobs: LibraryJob[]; emptyText: string; openJobId?: string }) {
  const { t } = useTranslation()
  const toast = useToast()
  const format = useDateTimeFormat()
  const [expandedId, setExpandedId] = useState<string | null>(null)
  const [expandedLog, setExpandedLog] = useState<JobLogState>(EMPTY_JOB_LOG)
  const [logFailed, setLogFailed] = useState(false)
  const autoExpandedRef = useRef(false)
  const logRef = useRef<JobLogState>(EMPTY_JOB_LOG)
  const expandedRef = useRef<LibraryJob | null>(null)
  const loadingRef = useRef(false)
  const statusRef = useRef<string | undefined>(undefined)
  const markedBefore = useRef<string | undefined>(undefined)

  const showLog = useCallback((log: JobLogState, failed = false) => {
    logRef.current = log
    setExpandedLog(log)
    setLogFailed(failed)
  }, [])

  const loadJobLogs = useCallback(async (job: LibraryJob) => {
    expandedRef.current = job
    setExpandedId(job.id)
    loadingRef.current = true
    try {
      const { data } = await api.get(`/libraries/${job.library_id}/jobs/${job.id}`, { noCache: true })
      if (expandedRef.current?.id === job.id) showLog({ text: data.logs || '', entries: data.log_entries || 0 })
    } catch {
      if (expandedRef.current?.id === job.id) showLog(EMPTY_JOB_LOG, true)
    } finally {
      if (expandedRef.current?.id === job.id) loadingRef.current = false
    }
  }, [showLog])

  useEffect(() => {
    if (!expandedId) return
    return onJobLog((frame) => {
      const job = expandedRef.current
      if (!job || frame.job_id !== job.id || loadingRef.current) return
      const next = appendJobLog(logRef.current, frame)
      if (next === null) void loadJobLogs(job)
      else if (next !== logRef.current) showLog(next)
    })
  }, [expandedId, loadJobLogs, showLog])

  useEffect(() => {
    const job = jobs.find((j) => j.id === expandedId)
    const previous = statusRef.current
    statusRef.current = job?.status
    if (job && previous === 'running' && job.status !== 'running') void loadJobLogs(job)
  }, [jobs, expandedId, loadJobLogs])

  useEffect(() => {
    if (jobs.length === 0 || autoExpandedRef.current) return
    autoExpandedRef.current = true
    void loadJobLogs(jobs.find((job) => job.id === openJobId) ?? jobs[0])
  }, [jobs, openJobId, loadJobLogs])

  const cancelJob = async (job: LibraryJob) => {
    try {
      // Waiting jobs end at once, a running one only after its current file
      const { data } = await api.delete(`/libraries/${job.library_id}/jobs/${job.id}`)
      toast.success(data?.status === 'cancelled' ? 'libraryActivity.jobCancelled' : 'libraryActivity.cancelRequested')
    } catch {
      toast.error('common.error')
    }
  }

  const toggleJob = (job: LibraryJob) => {
    if (expandedId === job.id) {
      expandedRef.current = null
      setExpandedId(null)
      showLog(EMPTY_JOB_LOG)
      return
    }
    void loadJobLogs(job)
  }

  const clickRow = (event: MouseEvent, job: LibraryJob) => {
    if ((event.target as Element).closest('button, pre, [role=alert]')) return
    // Marking log lines can end outside the log, and that click must not close it. A mark that was there before the click does not count
    const marked = window.getSelection()?.toString()
    if (marked && marked !== markedBefore.current) return
    toggleJob(job)
  }

  if (jobs.length === 0) return <EmptyState>{emptyText}</EmptyState>

  const renderJob = (job: LibraryJob) => {
    const running = job.status === 'running'
    const expanded = expandedId === job.id
    const type = translateJobType(job.job_type, t)
    const detail = [job.job_type === 'scan' || !job.library_name ? '' : type, scanScopeLabel(job, t), scanOutcomeLabel(job, t)].filter(Boolean).join(', ')
    return (
      <div
        key={job.id}
        onMouseDown={() => { markedBefore.current = window.getSelection()?.toString() }}
        onClick={(event) => clickRow(event, job)}
        className="cursor-pointer"
      >
        <div className="-mx-2 px-2 py-2.5 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-control transition hover:bg-fill">
          <span className="body-secondary w-12 shrink-0 tabular-nums">{format.formatTime(job.created_at)}</span>
          <div className="min-w-40 flex-1">
            <p className="text-sm">
              <span className="font-medium">{job.library_name || type}</span>
              {detail && <span className="caption">{' '}{detail}</span>}
            </p>
            {running && job.current_item && <p className="hint break-all">{job.current_item}</p>}
          </div>
          <div className="ml-auto flex items-center gap-3">
            {running && typeof job.progress === 'number' && (
              <div className="flex w-32 items-center gap-2">
                <ProgressBar value={job.progress} height="xs" className="flex-1" />
                <span className="caption tabular-nums">{job.progress}%</span>
              </div>
            )}
            {isActiveJobStatus(job.status) && (
              <Button size="sm" onClick={() => void cancelJob(job)}>
                {t('libraryActivity.cancelJob')}
              </Button>
            )}
            {job.status !== 'completed' && !(running && typeof job.progress === 'number') && <Badge tone={statusTone(job.status)}>{translateJobStatus(job.status, t)}</Badge>}
            {job.status === 'completed' && job.started_at && job.completed_at && (
              <span className="caption tabular-nums">{formatElapsed(job.started_at, job.completed_at)}</span>
            )}
            <DisclosureButton open={expanded} label={t('libraryActivity.jobLog')} onClick={() => toggleJob(job)} />
          </div>
        </div>
        {expanded && logFailed && (
          <RetryAlert className="mb-3" retryLabel={t('common.retry')} onRetry={() => void loadJobLogs(job)}>
            {t('libraryActivity.logLoadFailed')}
          </RetryAlert>
        )}
        {expanded && !logFailed && <JobLog text={localLogTimes(expandedLog.text, format.formatClock) || t('libraryActivity.noLogsYet')} />}
      </div>
    )
  }

  return (
    <div className="space-y-6">
      {groupByDay(jobs, (job) => job.created_at, format.dayKey).map((day) => (
        <section key={day.key}>
          <h3 className="caption mb-1 font-medium">{dayLabel(day.key, format, t)}</h3>
          <div className="divide-y divide-line-subtle">{day.items.map(renderJob)}</div>
        </section>
      ))}
    </div>
  )
}
