// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Scheduled jobs admin panel, one card per periodic background job with its toggle, interval and last and next run
'use client'

import { useCallback, useEffect, useState } from 'react'
import { FiSettings } from 'react-icons/fi'
import { api } from '@/lib/api'
import { formatBytes } from '@/lib/format'
import { loadServerSettings, saveServerSettings, type SettingsBlob } from '@/lib/serverSettings'
import { clampNumberInput } from '@/lib/numberRange'
import { blurOnEnter } from '@/lib/useAutosave'
import { useJobsFeed } from '@/lib/jobsFeed'
import { useDateTimeFormat, useTranslation } from '@/lib/i18n'
import { useToast } from '@/lib/useToast'
import { useMinBusySet } from '@/lib/useMinBusy'
import { SettingRow, SettingsSection } from '@/components/ui/Settings'
import { RetryAlert } from '@/components/ui/Alert'
import { Button, IconButton } from '@/components/ui/Button'
import { Input, Select } from '@/components/ui/Input'
import { Dialog } from '@/components/ui/Dialog'
import { Switch } from '@/components/ui/Switch'
import { CheckboxField } from '@/components/ui/CheckboxField'
import { Badge } from '@/components/ui/Badge'

type SettingsOwner = 'jobs' | 'scanner'

const ENDPOINTS: Record<SettingsOwner, string> = { jobs: '/settings/jobs', scanner: '/settings/scanner' }

// The server's MaxPregenWorkers bounds the same range
const PREGEN_WORKER_OPTIONS = [1, 2, 3, 4]

interface JobDescriptor {
  id: string
  nameKey: string
  descKey: string
  configurable?: boolean
  enableOwner: SettingsOwner
  enableField: string
  intervalOwner: SettingsOwner
  intervalField: string
}

const JOBS: JobDescriptor[] = [
  {
    id: 'auto_scan',
    nameKey: 'scheduledJobs.autoScan.name',
    descKey: 'scheduledJobs.autoScan.desc',
    enableOwner: 'scanner',
    enableField: 'auto_scan_enabled',
    intervalOwner: 'scanner',
    intervalField: 'auto_scan_interval_hours',
  },
  {
    id: 'cast_sync',
    nameKey: 'scheduledJobs.castSync.name',
    descKey: 'scheduledJobs.castSync.desc',
    enableOwner: 'jobs',
    enableField: 'cast_sync_enabled',
    intervalOwner: 'jobs',
    intervalField: 'cast_sync_interval_hours',
  },
  {
    id: 'certification_sync',
    nameKey: 'scheduledJobs.certificationSync.name',
    descKey: 'scheduledJobs.certificationSync.desc',
    enableOwner: 'jobs',
    enableField: 'certification_sync_enabled',
    intervalOwner: 'jobs',
    intervalField: 'certification_sync_interval_hours',
  },
  {
    id: 'trickplay_pregen',
    nameKey: 'scheduledJobs.trickplayPregen.name',
    descKey: 'scheduledJobs.trickplayPregen.desc',
    configurable: true,
    enableOwner: 'jobs',
    enableField: 'trickplay_pregen_enabled',
    intervalOwner: 'jobs',
    intervalField: 'trickplay_pregen_interval_hours',
  },
  {
    id: 'intro_detect',
    nameKey: 'common.introDetection',
    descKey: 'scheduledJobs.introDetect.desc',
    enableOwner: 'jobs',
    enableField: 'intro_detect_enabled',
    intervalOwner: 'jobs',
    intervalField: 'intro_detect_interval_hours',
  },
  {
    id: 'lyrics_fetch',
    nameKey: 'scheduledJobs.lyricsFetch.name',
    descKey: 'scheduledJobs.lyricsFetch.desc',
    enableOwner: 'jobs',
    enableField: 'lyrics_fetch_enabled',
    intervalOwner: 'jobs',
    intervalField: 'lyrics_fetch_interval_hours',
  },
  {
    id: 'maintenance',
    nameKey: 'scheduledJobs.maintenance.name',
    descKey: 'scheduledJobs.maintenance.desc',
    enableOwner: 'jobs',
    enableField: 'maintenance_enabled',
    intervalOwner: 'jobs',
    intervalField: 'maintenance_interval_hours',
  },
  {
    id: 'database_backup',
    nameKey: 'scheduledJobs.databaseBackup.name',
    descKey: 'scheduledJobs.databaseBackup.desc',
    configurable: true,
    enableOwner: 'jobs',
    enableField: 'database_backup_enabled',
    intervalOwner: 'jobs',
    intervalField: 'database_backup_interval_hours',
  },
]

export default function ScheduledJobsPanel() {
  const { t, languageTag } = useTranslation()
  const { formatDateTime } = useDateTimeFormat()
  const toast = useToast()
  const { isBusy, run } = useMinBusySet()
  const { schedules } = useJobsFeed(true)
  const [settings, setSettings] = useState<Record<SettingsOwner, SettingsBlob> | null>(null)
  const [configuring, setConfiguring] = useState<string | null>(null)
  const [intervalDrafts, setIntervalDrafts] = useState<Record<string, string>>({})
  const [loading, setLoading] = useState(true)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const [jobs, scanner] = await Promise.all([loadServerSettings(ENDPOINTS.jobs), loadServerSettings(ENDPOINTS.scanner)])
      setSettings({ jobs, scanner })
    } catch {
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  const saveField = async (owner: SettingsOwner, field: string, value: unknown) => {
    if (!settings) return
    const previous = settings[owner][field]
    const apply = (next: unknown) =>
      setSettings((current) => current && ({ ...current, [owner]: { ...current[owner], [field]: next } }))
    apply(value)
    try {
      await saveServerSettings(ENDPOINTS[owner], { [field]: value })
      // The server clamps what it stores, so the field shows the stored value rather than the typed one
      const stored = await loadServerSettings(ENDPOINTS[owner])
      apply(stored[field])
      toast.success('scheduledJobs.saved')
    } catch {
      apply(previous)
      toast.error('scheduledJobs.saveFailed')
    }
  }

  const runNow = (id: string) =>
    run(id, async () => {
      try {
        await api.post(`/admin/jobs/schedules/${id}/run`)
        toast.success('scheduledJobs.runStarted')
      } catch {
        toast.error('scheduledJobs.saveFailed')
      }
    })

  if (loading) {
    return <p className="body-secondary py-6">{t('common.loading')}</p>
  }

  if (!settings) {
    return (
      <RetryAlert retryLabel={t('common.retry')} onRetry={() => void load()}>
        {t('scheduledJobs.loadFailed')}
      </RetryAlert>
    )
  }

  const keptCopies = Number(settings.jobs.database_backup_keep) || 7

  return (
    <SettingsSection plain title={t('scheduledJobs.tabTitle')}>
      {JOBS.map((job) => {
        const status = schedules.find((s) => s.id === job.id)
        // The server lists no backup job when it runs on PostgreSQL
        if (job.id === 'database_backup' && !status) return null
        const copies = job.id === 'database_backup' ? Number(status?.extra?.copies) || 0 : 0
        const enabled = Boolean(settings[job.enableOwner]?.[job.enableField] ?? status?.enabled)
        const interval = Number(settings[job.intervalOwner]?.[job.intervalField]) || 0
        return (
          <div key={job.id} className="tile flex flex-col gap-3 md:flex-row md:items-center md:justify-between md:gap-8">
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-3">
                <p className="font-semibold">{t(job.nameKey)}</p>
                {status?.running && !status.paused && <Badge tone="accent">{t('scheduledJobs.running')}</Badge>}
                {status?.paused && <Badge tone="neutral">{t('scheduledJobs.paused')}</Badge>}
              </div>
              <p className="hint">{t(job.descKey)}</p>
              <p className="caption">
                {status?.last_run ? t('scheduledJobs.lastRun', { date: formatDateTime(status.last_run) }) : t('scheduledJobs.never')}
                {status?.next_run && enabled && `, ${t('scheduledJobs.nextRun', { date: formatDateTime(status.next_run) })}`}
              </p>
              {copies > 0 && (
                <p className="caption break-words">
                  {t(copies === 1 ? 'scheduledJobs.databaseBackup.copiesOne' : 'scheduledJobs.databaseBackup.copies', {
                    count: String(copies),
                    size: formatBytes(Number(status?.extra?.total_bytes), { locale: languageTag }),
                    folder: String(status?.extra?.folder ?? ''),
                  })}
                </p>
              )}
              {job.id === 'trickplay_pregen' && status?.extra && status.running && (
                <p className="caption">
                  {t('scheduledJobs.trickplayPregen.progress', {
                    done: String(status.extra.done ?? 0),
                    total: String(status.extra.total ?? 0),
                  })}
                </p>
              )}
              {job.id === 'lyrics_fetch' && status?.extra && status.running && (
                <p className="caption">
                  {t('scheduledJobs.lyricsFetch.progress', {
                    done: String(status.extra.done ?? 0),
                    total: String(status.extra.total ?? 0),
                    found: String(status.extra.found ?? 0),
                  })}
                </p>
              )}
              {job.id === 'intro_detect' && status?.extra && status.running && (
                <p className="caption">
                  {t('scheduledJobs.introDetect.progress', {
                    done: String(status.extra.seasons_done ?? 0),
                    total: String(status.extra.seasons_total ?? 0),
                  })}
                </p>
              )}
            </div>
            <div className="flex shrink-0 flex-wrap items-center gap-3">
              {job.configurable && (
                <IconButton size="sm" onClick={() => setConfiguring(job.id)} title={t('scheduledJobs.configureJob', { job: t(job.nameKey) })}>
                  <FiSettings className="size-4" />
                </IconButton>
              )}
              <Button variant="ghost" loading={isBusy(job.id)} onClick={() => void runNow(job.id)} disabled={status?.running}>
                {t('common.start')}
              </Button>
              <label className="flex items-center gap-2 text-sm text-ink-80">
                {t('scheduledJobs.interval')}
                <Input
                  type="number"
                  fullWidth={false}
                  min={1}
                  max={720}
                  value={intervalDrafts[job.id] ?? String(interval)}
                  onChange={(e) => {
                    const text = e.target.value
                    setIntervalDrafts((prev) => ({ ...prev, [job.id]: text }))
                  }}
                  onBlur={(e) => {
                    const next = clampNumberInput(e.currentTarget, interval)
                    setIntervalDrafts((prev) => {
                      const rest = { ...prev }
                      delete rest[job.id]
                      return rest
                    })
                    if (next !== interval) void saveField(job.intervalOwner, job.intervalField, next)
                  }}
                  onKeyDown={blurOnEnter}
                  className="w-20"
                />
                <span className="caption">{t('scheduledJobs.hours')}</span>
              </label>
              <Switch
                className="max-md:ml-auto"
                aria-label={t(job.nameKey)}
                checked={enabled}
                onChange={(e) => saveField(job.enableOwner, job.enableField, e.target.checked)}
              />
            </div>
          </div>
        )
      })}

      <Dialog
        open={configuring === 'database_backup'}
        onClose={() => setConfiguring(null)}
        title={t('scheduledJobs.databaseBackup.name')}
        size="md"
      >
        <SettingRow as="label" compact label={t('scheduledJobs.databaseBackup.keep')} hint={t('scheduledJobs.databaseBackup.keepHint')}>
          <Input
            key={keptCopies}
            type="number"
            fullWidth={false}
            min={1}
            max={60}
            defaultValue={keptCopies}
            onBlur={(e) => {
              const next = Math.round(clampNumberInput(e.currentTarget, keptCopies))
              e.currentTarget.value = String(next)
              if (next !== keptCopies) void saveField('jobs', 'database_backup_keep', next)
            }}
            onKeyDown={blurOnEnter}
            className="w-20"
          />
        </SettingRow>
      </Dialog>

      <Dialog
        open={configuring === 'trickplay_pregen'}
        onClose={() => setConfiguring(null)}
        title={t('scheduledJobs.trickplayPregen.name')}
        subtitle={t('scheduledJobs.trickplayPregen.cpuNote')}
        size="md"
      >
        <div>
          <CheckboxField
            variant="row"
            className="py-3"
            label={t('scheduledJobs.trickplayPregen.pauseForPlayback')}
            checked={settings.jobs.trickplay_pregen_pause_for_playback !== false}
            onChange={(e) => saveField('jobs', 'trickplay_pregen_pause_for_playback', e.target.checked)}
          />
          <SettingRow as="label" compact label={t('scheduledJobs.trickplayPregen.parallelFiles')}>
            <Select
              fullWidth={false}
              value={String(settings.jobs.trickplay_pregen_workers || 1)}
              onChange={(e) => saveField('jobs', 'trickplay_pregen_workers', Number(e.target.value))}
            >
              {PREGEN_WORKER_OPTIONS.map((count) => (
                <option key={count} value={count}>
                  {count}
                </option>
              ))}
            </Select>
          </SettingRow>
          <SettingRow as="label" compact label={t('scheduledJobs.trickplayPregen.priority')}>
            <Select
              fullWidth={false}
              value={settings.jobs.trickplay_pregen_priority === 'normal' ? 'normal' : 'low'}
              onChange={(e) => saveField('jobs', 'trickplay_pregen_priority', e.target.value)}
            >
              <option value="low">{t('scheduledJobs.trickplayPregen.priorityLow')}</option>
              <option value="normal">{t('scheduledJobs.trickplayPregen.priorityNormal')}</option>
            </Select>
          </SettingRow>
        </div>
      </Dialog>
    </SettingsSection>
  )
}
