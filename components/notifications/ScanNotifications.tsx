// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// The "Activities" panel of the top bar, whose offline-download part only carries data in the native shell

'use client'

import { useMemo, type ReactNode } from 'react'
import { FiRefreshCw } from 'react-icons/fi'
import { JobSchedule, useJobsFeed } from '@/lib/jobsFeed'
import { activityRows, isActiveJobStatus, isWorking } from '@/lib/jobFilters'
import { useAuth } from '@/contexts/AuthContext'
import { canManageContent } from '@/lib/contentAccess'
import { useOffline } from '@/lib/offline/OfflineProvider'
import { useCatalogItems } from '@/lib/offline/useOfflineItem'
import { downloadFailureText, downloadProgressLabel } from '@/lib/offline/progressLabel'
import type { DownloadedItem } from '@/lib/offline/catalog'
import { useDateTimeFormat, useTranslation } from '@/lib/i18n'
import { formatPercent } from '@/lib/format'
import { activityDetail, nextScanLabel, translateJobType } from '@/lib/jobLabels'
import { EmptyState } from '@/components/ui/EmptyState'
import { Popover, PopoverTrigger, popoverActionClass } from '@/components/ui/Popover'
import { ProgressBar } from '@/components/ui/ProgressBar'
import { cn } from '@/lib/cn'

interface ScanNotificationsProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  onOpenFullView: () => void
}

const MAX_JOB_ROWS = 8
const MAX_DOWNLOAD_ROWS = 6

const SCHEDULE_NAME_KEYS: Record<string, string> = {
  cast_sync: 'scheduledJobs.castSync.name',
  certification_sync: 'scheduledJobs.certificationSync.name',
  trickplay_pregen: 'scheduledJobs.trickplayPregen.name',
  intro_detect: 'common.introDetection',
  maintenance: 'scheduledJobs.maintenance.name',
  database_backup: 'scheduledJobs.databaseBackup.name',
}

function scheduleCurrentItem(schedule: JobSchedule): string | null {
  const item = (schedule.extra as Record<string, unknown> | undefined)?.current_item
  return typeof item === 'string' && item !== '' ? item : null
}

function scheduleProgress(schedule: JobSchedule): { done: number; total: number; percent: number } | null {
  const extra = schedule.extra || {}
  const [done = 0, total = 0] = extra.total ? [extra.done, extra.total] : [extra.seasons_done, extra.seasons_total]
  return total > 0 ? { done, total, percent: Math.min(100, Math.round((done / total) * 100)) } : null
}

const isActiveDownload = (item: DownloadedItem) => item.status === 'queued' || item.status === 'downloading'

function sortedDownloads(items: DownloadedItem[]): DownloadedItem[] {
  const rank = (item: DownloadedItem) =>
    isActiveDownload(item) ? 0 : item.status === 'error' ? 1 : 2
  return [...items]
    .sort((a, b) => {
      const r = rank(a) - rank(b)
      if (r !== 0) return r
      return (b.downloadedAt || '').localeCompare(a.downloadedAt || '')
    })
    .slice(0, MAX_DOWNLOAD_ROWS)
}

const RING_RADIUS = 16.5
const RING_LENGTH = 2 * Math.PI * RING_RADIUS

// Closed ring stands for work that reports no percentage
function ProgressRing({ percent }: { percent: number | undefined }) {
  return (
    <svg viewBox="0 0 40 40" className="absolute inset-0 -rotate-90" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
      <circle cx="20" cy="20" r={RING_RADIUS} className="text-fill-3" />
      <circle
        cx="20"
        cy="20"
        r={RING_RADIUS}
        className="text-primary-300"
        strokeDasharray={`${((percent ?? 100) / 100) * RING_LENGTH} ${RING_LENGTH}`}
        strokeLinecap="round"
      />
    </svg>
  )
}

export default function ScanNotifications({ open, onOpenChange, onOpenFullView }: ScanNotificationsProps) {
  const { t, languageTag } = useTranslation()
  const { formatTime } = useDateTimeFormat()
  const { user, account } = useAuth()
  const { isOffline } = useOffline()
  const isAdmin = canManageContent(user, account)
  const feed = useJobsFeed(isAdmin && !isOffline)
  const rows = useMemo(() => activityRows(feed.jobs).slice(0, MAX_JOB_ROWS), [feed.jobs])
  const runningSchedules = feed.schedules.filter(
    (schedule) => schedule.running && SCHEDULE_NAME_KEYS[schedule.id],
  )
  const pluginActivities = feed.pluginActivities
  const downloads = sortedDownloads(useCatalogItems())

  const activeRows = rows.filter(({ job }) => isActiveJobStatus(job.status))
  const activeDownloads = downloads.filter((item) => isActiveDownload(item))
  const showJobs = isAdmin && !isOffline
  const busy = activeRows.length + activeDownloads.length + runningSchedules.length + pluginActivities.length > 0
  const working =
    isWorking(rows.map(({ job }) => job), runningSchedules) || pluginActivities.length > 0 || activeDownloads.some((item) => item.status === 'downloading')
  const percent = [
    ...rows.filter(({ job }) => job.status === 'running').map(({ job }) => job.progress),
    ...runningSchedules.map((schedule) => scheduleProgress(schedule)?.percent),
    ...pluginActivities.map((activity) => activity.progress),
    ...activeDownloads.map((item) => item.progress),
  ].find((value) => typeof value === 'number')
  const nothing = downloads.length === 0 && (!showJobs || rows.length + runningSchedules.length + pluginActivities.length === 0)

  return (
    <Popover
      open={open}
      onOpenChange={onOpenChange}
      title={t('activities.title')}
      trigger={
        <PopoverTrigger open={open} onClick={() => onOpenChange(!open)} title={t('activities.title')}>
          <FiRefreshCw className={cn('size-[18px]', working && 'animate-spin [animation-duration:2s] motion-reduce:animate-none')} />
          {busy && <ProgressRing percent={percent} />}
        </PopoverTrigger>
      }
      action={
        showJobs ? (
          <button
            type="button"
            onClick={() => {
              onOpenChange(false)
              onOpenFullView()
            }}
            className={popoverActionClass}
          >
            {t('libraryActivity.openFullView')}
          </button>
        ) : undefined
      }
    >
      {nothing && <EmptyState className="px-4 pb-6 pt-3">{t('activities.empty')}</EmptyState>}
      <div className="px-4 pb-2.5">
        {showJobs && pluginActivities.map((activity) => (
          <ActivityLine
            key={activity.plugin_id + activity.key}
            lead={typeof activity.progress === 'number' ? formatPercent(activity.progress, languageTag) : ''}
            title={activity.plugin_name}
            detail={activity.title}
            progress={activity.progress}
          />
        ))}
        {showJobs && runningSchedules.map((schedule) => {
          const progress = scheduleProgress(schedule)
          return (
            <ActivityLine
              key={schedule.id}
              lead={progress ? formatPercent(progress.percent, languageTag) : ''}
              title={t(SCHEDULE_NAME_KEYS[schedule.id])}
              detail={[schedule.paused && t('scheduledJobs.paused'), progress && `${progress.done}/${progress.total}`, scheduleCurrentItem(schedule)].filter(Boolean).join(', ')}
              progress={progress?.percent}
            />
          )
        })}
        {downloads.map((item) => {
          const active = isActiveDownload(item)
          return (
            <ActivityLine
              key={item.mediaId}
              lead={active ? formatPercent(item.progress ?? 0, languageTag) : ''}
              title={item.title}
              detail={active ? downloadProgressLabel(t, item) : item.status === 'error' ? downloadFailureText(t, item) || t('downloads.failed') : t('offline.downloaded')}
              failed={item.status === 'error'}
              progress={active ? item.progress ?? 0 : undefined}
            />
          )
        })}
        {showJobs && rows.map(({ job, waiting }) => {
          const running = job.status === 'running'
          return (
            <ActivityLine
              key={job.id}
              lead={running && typeof job.progress === 'number' ? formatPercent(job.progress, languageTag) : formatTime((running ? job.started_at : job.completed_at) ?? job.created_at)}
              title={job.library_name || translateJobType(job.job_type, t)}
              detail={activityDetail(job, t)}
              failed={job.status === 'failed'}
              progress={running ? job.progress : undefined}
              running={running}
            >
              {waiting && <p className="hint">{nextScanLabel(waiting, t)}</p>}
            </ActivityLine>
          )
        })}
      </div>
    </Popover>
  )
}

function ActivityLine({
  lead,
  title,
  detail,
  progress,
  running = progress !== undefined,
  failed = false,
  children,
}: {
  lead: string
  title: string
  detail?: string
  progress?: number
  running?: boolean
  failed?: boolean
  children?: ReactNode
}) {
  return (
    <div className="flex gap-3 py-2.5 text-sm">
      <span className={cn('w-12 shrink-0 font-semibold tabular-nums', running ? 'text-primary-300' : 'text-ink-50')}>{lead}</span>
      <div className="min-w-0 flex-1">
        <p className="truncate font-semibold">{title}</p>
        {detail && <p className={cn('mt-0.5 break-words', running && 'truncate', failed ? 'text-xs text-danger-300' : 'caption')}>{detail}</p>}
        {progress !== undefined && <ProgressBar value={progress} height="xs" className="mt-2" />}
        {children}
      </div>
    </div>
  )
}
