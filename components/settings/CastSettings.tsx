// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// People and cast sync settings, with the background actor sync and local or TMDB-hosted photos

'use client'

import { useEffect, useState } from 'react'
import { FiInfo } from 'react-icons/fi'
import { api } from '@/lib/api'
import { useTranslation } from '@/lib/i18n'
import { useToast } from '@/lib/useToast'
import { blurOnEnter, useAutosave } from '@/lib/useAutosave'
import { useMinBusy } from '@/lib/useMinBusy'
import { clampNumberInput } from '@/lib/numberRange'
import { loadServerSettings, saveServerSettings } from '@/lib/serverSettings'
import { useJobsFeed } from '@/lib/jobsFeed'
import { SettingRow, SettingsSection } from '@/components/ui/Settings'
import { Alert } from '@/components/ui/Alert'
import { Button, IconButton } from '@/components/ui/Button'
import { CheckboxField } from '@/components/ui/CheckboxField'
import { Input } from '@/components/ui/Input'

interface CastStatus {
  people: number
  media_with_cast: number
  media_pending: number
  pending_new: number
  failed: number
  empty_cast: number
  no_tmdb_id: number
  last_error: string
  tmdb_key_missing: boolean
  local_images: number
  syncing: boolean
}

interface CastForm {
  cast_local_images: boolean
  cast_sync_max_members: number
  cast_sync_retry_hours: number
}

const DEFAULT_MAX_MEMBERS = 15
const DEFAULT_RETRY_HOURS = 168
const JOBS_ENDPOINT = '/settings/jobs'
const METADATA_ENDPOINT = '/settings/metadata'

// The three cast fields live in two blobs, so one save can touch both
async function saveCastSettings(patch: Partial<CastForm>) {
  const { cast_local_images: images, ...jobsPatch } = patch
  if (Object.keys(jobsPatch).length > 0) await saveServerSettings(JOBS_ENDPOINT, jobsPatch)
  if (images !== undefined) await saveServerSettings(METADATA_ENDPOINT, { cast_local_images: images })
}

export default function CastSettings() {
  const { t } = useTranslation()
  const toast = useToast()
  const { draft, reset, edit, commit } = useAutosave<CastForm>({ save: saveCastSettings })
  const [status, setStatus] = useState<CastStatus | null>(null)
  const [detailsOpen, setDetailsOpen] = useState(false)
  const { busy: syncBusy, run } = useMinBusy()

  const { schedules } = useJobsFeed(true)
  const sweep = schedules.find((schedule) => schedule.id === 'cast_sync')
  const sweepRunning = sweep?.running ?? false
  const syncing = sweepRunning || (status?.syncing ?? false)
  const live = sweepRunning && sweep?.extra && status ? { ...status, ...sweep.extra } : status

  const loadStatus = () =>
    api.get('/admin/cast/status').then(({ data }) => setStatus(data)).catch(() => {})

  useEffect(() => {
    Promise.all([loadServerSettings(JOBS_ENDPOINT), loadServerSettings(METADATA_ENDPOINT)])
      .then(([jobs, metadata]) =>
        reset({
          cast_local_images: metadata.cast_local_images !== false,
          cast_sync_max_members: jobs.cast_sync_max_members || DEFAULT_MAX_MEMBERS,
          cast_sync_retry_hours: jobs.cast_sync_retry_hours || DEFAULT_RETRY_HOURS,
        }),
      )
      .catch(() => {})
  }, [reset])

  // Running sweeps carry their counts on the jobs feed, so the full status is read only when one starts or ends
  useEffect(() => {
    loadStatus()
  }, [sweepRunning])

  const syncNow = () =>
    run(async () => {
      try {
        await api.post('/admin/jobs/schedules/cast_sync/run')
        toast.successMessage(t('castSettings.syncStarted'))
      } catch {
        toast.error('common.saveFailed')
      }
    })

  return (
    <SettingsSection
      title={t('castSettings.title')}
      description={t('castSettings.hint')}
      actions={
        <Button
          variant="secondary"
          size="sm"
          loading={syncBusy || syncing}
          onClick={() => void syncNow()}
          className="shrink-0"
        >
          {t('castSettings.syncNow')}
        </Button>
      }
    >
      <CheckboxField
        variant="row"
        className="py-4"
        label={t('castSettings.localImages')}
        description={t('castSettings.localImagesDesc')}
        checked={draft?.cast_local_images ?? true}
        disabled={!draft}
        onChange={(e) => commit({ cast_local_images: e.target.checked })}
      />
      <SettingRow as="label" label={t('castSettings.maxMembers')} hint={t('castSettings.maxMembersHint')}>
        <Input
          type="number"
          min={1}
          max={100}
          value={draft?.cast_sync_max_members ?? DEFAULT_MAX_MEMBERS}
          disabled={!draft}
          onChange={(e) => edit({ cast_sync_max_members: parseInt(e.target.value, 10) || DEFAULT_MAX_MEMBERS })}
          onBlur={(e) => commit({ cast_sync_max_members: clampNumberInput(e.currentTarget, DEFAULT_MAX_MEMBERS) })}
          onKeyDown={blurOnEnter}
          fullWidth={false}
          className="w-32"
        />
      </SettingRow>
      <SettingRow as="label" label={t('castSettings.retryHours')} hint={t('castSettings.retryHoursHint')}>
        <Input
          type="number"
          min={1}
          max={8760}
          value={draft?.cast_sync_retry_hours ?? DEFAULT_RETRY_HOURS}
          disabled={!draft}
          onChange={(e) => edit({ cast_sync_retry_hours: parseInt(e.target.value, 10) || DEFAULT_RETRY_HOURS })}
          onBlur={(e) => commit({ cast_sync_retry_hours: clampNumberInput(e.currentTarget, DEFAULT_RETRY_HOURS) })}
          onKeyDown={blurOnEnter}
          fullWidth={false}
          className="w-32"
        />
      </SettingRow>

      {live && (
        <div className="py-4 space-y-2">
          <p className="flex items-center gap-2 body-secondary">
            <span>
              {syncing && live.media_pending > 0
                ? `${t('castSettings.syncing', { pending: String(live.media_pending) })}, `
                : ''}
              {t('castSettings.status', {
                people: String(live.people),
                withCast: String(live.media_with_cast),
                pending: String(live.media_pending),
                images: String(live.local_images),
              })}
            </span>
            <IconButton
              variant="ghost"
              size="sm"
              onClick={() => setDetailsOpen((open) => !open)}
              aria-label={t('castSettings.detailsToggle')}
              aria-expanded={detailsOpen}
              title={t('castSettings.detailsToggle')}
            >
              <FiInfo className="w-4 h-4" />
            </IconButton>
          </p>
          {live.tmdb_key_missing && (
            <Alert tone="warning">{t('castSettings.tmdbKeyMissing')}</Alert>
          )}
          {detailsOpen && (
            <div className="body-secondary space-y-1.5">
              <p>{t('castSettings.pendingNew', { count: String(live.pending_new) })}</p>
              <p>{t('castSettings.failed', { count: String(live.failed) })}</p>
              <p>{t('castSettings.emptyCast', { count: String(live.empty_cast) })}</p>
              <p>{t('castSettings.noTmdbId', { count: String(live.no_tmdb_id) })}</p>
              {live.failed > 0 && live.last_error && (
                <p className="pt-1">
                  {t('castSettings.lastError')}{' '}
                  <code className="text-xs bg-fill-2 rounded px-1.5 py-0.5 break-all">{live.last_error}</code>
                </p>
              )}
            </div>
          )}
        </div>
      )}
    </SettingsSection>
  )
}
