// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Change detection switch, the network poll interval and how the libraries follow their folders
'use client'

import { useEffect } from 'react'
import { useTranslation } from '@/lib/i18n'
import { useToast } from '@/lib/useToast'
import { useAutosave } from '@/lib/useAutosave'
import { useJobsFeed, type LibraryWatch } from '@/lib/jobsFeed'
import { groupLibraryWatches, watchCaption, type WatchGroup } from '@/lib/changeDetection'
import { loadServerSettings, saveServerSettings } from '@/lib/serverSettings'
import MissingRetentionRow from '@/components/settings/MissingRetentionRow'
import { SettingRow, SettingsSection } from '@/components/ui/Settings'
import { Select } from '@/components/ui/Input'
import { CheckboxField } from '@/components/ui/CheckboxField'
import { Badge, type BadgeTone } from '@/components/ui/Badge'

const ENDPOINT = '/settings/scanner'

// The server clamps the interval to the same range
const POLL_OPTIONS = [2, 5, 10, 15, 30, 60]

const MODE_KEYS: Record<LibraryWatch['mode'], string> = {
  events: 'changeDetection.state.events',
  poll: 'changeDetection.state.poll',
  starting: 'changeDetection.state.starting',
  unavailable: 'changeDetection.state.unavailable',
  off: 'changeDetection.state.off',
}

const MODE_TONES: Record<LibraryWatch['mode'], BadgeTone> = {
  events: 'success',
  poll: 'neutral',
  starting: 'neutral',
  unavailable: 'warning',
  off: 'neutral',
}

interface ChangeDetectionForm {
  change_detection_enabled: boolean
  change_detection_poll_minutes: number
}

export default function ChangeDetectionPanel() {
  const { t } = useTranslation()
  const toast = useToast()
  const { changeDetection } = useJobsFeed(true)
  const { draft, reset, commit } = useAutosave<ChangeDetectionForm>({ save: (patch) => saveServerSettings(ENDPOINT, patch) })

  useEffect(() => {
    let cancelled = false
    loadServerSettings(ENDPOINT)
      .then((data) => {
        if (cancelled) return
        reset({
          change_detection_enabled: data?.change_detection_enabled !== false,
          change_detection_poll_minutes: Number(data?.change_detection_poll_minutes) || 5,
        })
      })
      .catch(() => {
        if (!cancelled) toast.error('changeDetection.loadFailed')
      })
    return () => {
      cancelled = true
    }
  }, [reset, toast])

  const enabled = draft?.change_detection_enabled ?? true
  const pollMinutes = draft?.change_detection_poll_minutes ?? 5
  const libraries = enabled ? changeDetection?.libraries ?? [] : []

  const caption = (group: WatchGroup) =>
    watchCaption(group, pollMinutes)
      .map((part) => t(part.key, part.vars))
      .join(' ')

  return (
    <SettingsSection title={t('changeDetection.title')}>
      <CheckboxField
        variant="row"
        className="py-4"
        label={t('changeDetection.enable')}
        description={t('changeDetection.enableDesc')}
        checked={enabled}
        disabled={!draft}
        onChange={(e) => commit({ change_detection_enabled: e.target.checked })}
      />
      {groupLibraryWatches(libraries).map((group) => {
        const text = caption(group)
        return (
          <div key={group.key} className="flex items-start justify-between gap-4 py-3">
            <div className="min-w-0">
              <p className="text-sm font-medium">{group.names.join(', ')}</p>
              {text && <p className="caption">{text}</p>}
            </div>
            <Badge tone={MODE_TONES[group.mode] ?? 'neutral'} className="shrink-0 pt-0.5">
              {t(MODE_KEYS[group.mode] ?? 'changeDetection.state.starting')}
            </Badge>
          </div>
        )
      })}
      {enabled && (
        <SettingRow as="label" label={t('changeDetection.pollInterval')} hint={t('changeDetection.pollIntervalHint')}>
          <Select
            value={pollMinutes}
            disabled={!draft}
            onChange={(e) => commit({ change_detection_poll_minutes: Number(e.target.value) })}
            fullWidth={false}
            className="w-48"
          >
            {POLL_OPTIONS.map((option) => (
              <option key={option} value={option}>
                {t('changeDetection.minutes', { count: String(option) })}
              </option>
            ))}
          </Select>
        </SettingRow>
      )}
      <MissingRetentionRow />
    </SettingsSection>
  )
}
