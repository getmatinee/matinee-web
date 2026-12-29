// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Server-wide playback rules, the minimum resume position, watched threshold and concurrent-stream limit
'use client'

import { useCallback, useEffect, useState } from 'react'
import { useTranslation } from '@/lib/i18n'
import { clampNumberInput } from '@/lib/numberRange'
import { pick } from '@/lib/autosave'
import { blurOnEnter, useAutosave } from '@/lib/useAutosave'
import { loadServerSettings, saveServerSettings, type SettingsBlob } from '@/lib/serverSettings'
import { SettingRow, SettingsSection } from '@/components/ui/Settings'
import { Alert } from '@/components/ui/Alert'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'

type LoadState = 'loading' | 'failed' | 'ready'

interface PlaybackForm {
  min_resume_seconds: number
  watched_threshold_percent: number
  max_concurrent_streams: number
  max_pause_minutes_video: number
  max_pause_minutes_audio: number
}

type RuleField = keyof PlaybackForm

interface Rule {
  field: RuleField
  labelKey: string
  hintKey: string
  min: number
  max: number
  fallback: number
}

const RULES: Rule[] = [
  { field: 'min_resume_seconds', labelKey: 'serverSettings.minResumeSeconds', hintKey: 'serverSettings.minResumeSecondsHint', min: 0, max: 600, fallback: 0 },
  { field: 'watched_threshold_percent', labelKey: 'serverSettings.watchedThreshold', hintKey: 'serverSettings.watchedThresholdHint', min: 50, max: 100, fallback: 90 },
  { field: 'max_concurrent_streams', labelKey: 'serverSettings.maxConcurrentStreams', hintKey: 'serverSettings.maxConcurrentStreamsHint', min: 0, max: 100, fallback: 0 },
  { field: 'max_pause_minutes_video', labelKey: 'serverSettings.maxPauseVideo', hintKey: 'serverSettings.maxPauseVideoHint', min: 0, max: 10080, fallback: 0 },
  { field: 'max_pause_minutes_audio', labelKey: 'serverSettings.maxPauseAudio', hintKey: 'serverSettings.maxPauseAudioHint', min: 0, max: 10080, fallback: 0 },
]

function toForm(data: SettingsBlob): PlaybackForm {
  return {
    min_resume_seconds: data.min_resume_seconds ?? 120,
    watched_threshold_percent: data.watched_threshold_percent ?? 90,
    max_concurrent_streams: data.max_concurrent_streams ?? 0,
    max_pause_minutes_video: data.max_pause_minutes_video ?? 60,
    max_pause_minutes_audio: data.max_pause_minutes_audio ?? 0,
  }
}

export default function PlaybackRulesSettings() {
  const { t } = useTranslation()
  const [loadState, setLoadState] = useState<LoadState>('loading')
  const { draft, reset, edit, commit } = useAutosave<PlaybackForm>({
    save: async (patch) => {
      await saveServerSettings('/settings/server', patch)
      return pick(toForm(await loadServerSettings('/settings/server')), Object.keys(patch) as RuleField[])
    },
  })

  // Saving merges over a fresh copy of the blob, so a form built from defaults before a load would write those defaults
  const reload = useCallback(() => {
    setLoadState('loading')
    loadServerSettings('/settings/server')
      .then((data) => {
        reset(toForm(data))
        setLoadState('ready')
      })
      .catch(() => setLoadState('failed'))
  }, [reset])

  useEffect(() => {
    reload()
  }, [reload])

  if (loadState === 'loading') return <p className="body-secondary">{t('common.loading')}</p>

  return (
    <SettingsSection title={t('serverSettings.playback')}>
      {loadState === 'failed' || !draft ? (
        <div className="py-4">
          <Alert tone="danger" className="flex items-center justify-between gap-3">
            <span>{t('serverSettings.playbackLoadFailed')}</span>
            <Button variant="secondary" size="sm" onClick={reload}>
              {t('common.retry')}
            </Button>
          </Alert>
        </div>
      ) : (
        RULES.map((rule) => (
          <SettingRow key={rule.field} as="label" label={t(rule.labelKey)} hint={t(rule.hintKey)}>
            <Input
              type="number"
              min={rule.min}
              max={rule.max}
              value={draft[rule.field]}
              onChange={(e) => edit({ [rule.field]: parseFloat(e.target.value) || rule.fallback } as Partial<PlaybackForm>)}
              onBlur={(e) => commit({ [rule.field]: clampNumberInput(e.currentTarget, rule.fallback) } as Partial<PlaybackForm>)}
              onKeyDown={blurOnEnter}
              fullWidth={false}
              className="w-32"
            />
          </SettingRow>
        ))
      )}
    </SettingsSection>
  )
}
