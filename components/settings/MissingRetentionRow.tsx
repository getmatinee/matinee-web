// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// How long an entry whose files are gone is kept before a scan removes it

'use client'

import { useEffect } from 'react'
import { useTranslation } from '@/lib/i18n'
import { useToast } from '@/lib/useToast'
import { useAutosave } from '@/lib/useAutosave'
import { loadServerSettings, saveServerSettings } from '@/lib/serverSettings'
import { SettingRow } from '@/components/ui/Settings'
import { Select } from '@/components/ui/Input'

const ENDPOINT = '/settings/scanner'

// Zero keeps an entry until an admin removes it
const RETENTION_OPTIONS = [0, 7, 30, 90]

interface RetentionForm {
  missing_retention_days: number
}

export default function MissingRetentionRow() {
  const { t } = useTranslation()
  const toast = useToast()
  const { draft, reset, commit } = useAutosave<RetentionForm>({ save: (patch) => saveServerSettings(ENDPOINT, patch) })

  useEffect(() => {
    let cancelled = false
    loadServerSettings(ENDPOINT)
      .then((data) => {
        if (!cancelled) reset({ missing_retention_days: Number(data?.missing_retention_days) || 0 })
      })
      .catch(() => {
        if (!cancelled) toast.error('missingEntries.loadFailed')
      })
    return () => {
      cancelled = true
    }
  }, [reset, toast])

  return (
    <SettingRow as="label" label={t('missingEntries.retention')} hint={t('missingEntries.retentionHint')}>
      <Select
        value={draft?.missing_retention_days ?? 0}
        disabled={!draft}
        onChange={(e) => commit({ missing_retention_days: Number(e.target.value) })}
        fullWidth={false}
        className="w-48"
      >
        {RETENTION_OPTIONS.map((option) => (
          <option key={option} value={option}>
            {option === 0 ? t('missingEntries.never') : t('missingEntries.days', { count: String(option) })}
          </option>
        ))}
      </Select>
    </SettingRow>
  )
}
