// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Configures the kids profile with its visible libraries, the maximum certification age and the exit PIN
'use client'

import { useEffect, useState } from 'react'
import { api } from '@/lib/api'
import { useTranslation } from '@/lib/i18n'
import { useToast } from '@/lib/useToast'
import { getApiErrorMessage } from '@/lib/apiError'
import { Input } from '@/components/ui/Input'
import { SecretInput } from '@/components/ui/SecretInput'
import { SettingRow } from '@/components/ui/Settings'
import { ActionRow, RowGroup } from '@/components/ui/PagedDialog'
import { LibraryAccessList, type LibraryAccessItem } from '@/components/settings/LibraryAccessList'

// The save button lives in the dialog footer and reaches the form through this id
export const KIDS_PROFILE_FORM_ID = 'kids-profile-form'

export interface KidsSettings {
  kids_profile_enabled: boolean
  kids_mode_active: boolean
  max_age: number
  pin_set: boolean
  library_ids: string[]
}

interface KidsProfileTabProps {
  settings: KidsSettings
  onSaved: (settings: KidsSettings) => void
  onBusyChange: (busy: boolean) => void
}

export default function KidsProfileTab({ settings, onSaved, onBusyChange }: KidsProfileTabProps) {
  const { t } = useTranslation()
  const toast = useToast()
  const [libraries, setLibraries] = useState<LibraryAccessItem[]>([])
  const [libraryIds, setLibraryIds] = useState<string[]>(settings.library_ids)
  const [maxAge, setMaxAge] = useState(settings.max_age)
  const [pin, setPin] = useState('')
  const [pinConfirm, setPinConfirm] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    onBusyChange(busy)
  }, [busy, onBusyChange])

  useEffect(() => {
    api
      .get('/libraries')
      .then(({ data }) => setLibraries(data || []))
      .catch(() => setLibraries([]))
  }, [])

  const toggleLibrary = (id: string) => setLibraryIds((prev) => (prev.includes(id) ? prev.filter((l) => l !== id) : [...prev, id]))

  // Stored ids may point at a deleted library, so the count only covers what the list shows
  const selectedCount = libraries.filter((library) => libraryIds.includes(library.id)).length

  const save = async () => {
    if (pin && !/^[0-9]{4,6}$/.test(pin)) {
      toast.error('kids.pinInvalid')
      return
    }
    if (pin !== pinConfirm) {
      toast.error('kids.pinMismatch')
      return
    }
    if (!pin && !settings.pin_set) {
      toast.error('kids.pinRequired')
      return
    }
    setBusy(true)
    try {
      const { data } = await api.put('/me/kids', {
        kids_profile_enabled: true,
        max_age: maxAge,
        pin: pin || undefined,
        library_ids: libraryIds,
      })
      setPin('')
      setPinConfirm('')
      onSaved(data)
      toast.success('userSettings.saved')
    } catch (error) {
      toast.errorMessage(getApiErrorMessage(error, t('common.saveFailed')))
    } finally {
      setBusy(false)
    }
  }

  return (
    <form
      id={KIDS_PROFILE_FORM_ID}
      onSubmit={(e) => {
        e.preventDefault()
        void save()
      }}
    >
      <RowGroup title={t('kids.childSees')}>
        <ActionRow label={t('kids.maxAge')} hint={t('kids.maxAgeHint')}>
          <Input
            type="number"
            fullWidth={false}
            min={0}
            max={18}
            value={maxAge}
            onChange={(e) => setMaxAge(Math.min(18, Math.max(0, parseInt(e.target.value, 10) || 0)))}
            className="w-20 text-right"
          />
          <span className="body-secondary">{t('common.years')}</span>
        </ActionRow>
        <SettingRow
          compact
          className="sm:items-start!"
          label={t('kids.allowedLibraries')}
          hint={selectedCount === 0 ? t('kids.allowedLibrariesHint') : undefined}
        >
          <div className="w-full">
            <LibraryAccessList
              libraries={libraries}
              selectedIds={libraryIds}
              onToggle={toggleLibrary}
              emptyLabel={t('profilesAccess.noLibraries')}
            />
          </div>
        </SettingRow>
      </RowGroup>
      <RowGroup title={t('common.pin')}>
        <SettingRow as="label" compact label={t(settings.pin_set ? 'common.newPin' : 'common.setPin')} hint={t('kids.pinHint')}>
          <SecretInput
            inputMode="numeric"
            maxLength={6}
            autoComplete="new-password"
            value={pin}
            stored={settings.pin_set}
            onChange={(e) => {
              setPin(e.target.value.replace(/\D/g, ''))
              setPinConfirm('')
            }}
          />
        </SettingRow>
        {pin && (
          <SettingRow as="label" compact label={t('kids.pinConfirm')}>
            <SecretInput
              inputMode="numeric"
              maxLength={6}
              autoComplete="new-password"
              value={pinConfirm}
              stored={false}
              onChange={(e) => setPinConfirm(e.target.value.replace(/\D/g, ''))}
            />
          </SettingRow>
        )}
      </RowGroup>
    </form>
  )
}
