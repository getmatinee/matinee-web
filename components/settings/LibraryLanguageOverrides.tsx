// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Per-library language overrides, for a household that watches one library in its original language
'use client'

import { useEffect, useState } from 'react'
import { api } from '@/lib/api'
import { useTranslation } from '@/lib/i18n'
import { useToast } from '@/lib/useToast'
import { ORIGINAL_AUDIO, useContentLanguages, type LanguageOption } from '@/lib/contentLanguages'
import { RowGroup } from '@/components/ui/PagedDialog'
import { Select } from '@/components/ui/Input'

const VIDEO_LIBRARY_TYPES = new Set(['movie', 'tv', 'documentary'])

interface Library {
  id: string
  name: string
  library_type: string
}

interface Override {
  library_id: string
  audio_language?: string | null
  subtitle_language?: string | null
}

export default function LibraryLanguageOverrides() {
  const { t } = useTranslation()
  const toast = useToast()
  const contentLanguages = useContentLanguages(true)
  const [libraries, setLibraries] = useState<Library[]>([])
  const [overrides, setOverrides] = useState<Record<string, Override>>({})

  useEffect(() => {
    let cancelled = false
    Promise.all([api.get('/libraries'), api.get('/me/library-languages')])
      .then(([libs, prefs]) => {
        if (cancelled) return
        setLibraries(((libs.data || []) as Library[]).filter((library) => VIDEO_LIBRARY_TYPES.has(library.library_type)))
        const byLibrary: Record<string, Override> = {}
        for (const override of prefs.data?.overrides || []) byLibrary[override.library_id] = override
        setOverrides(byLibrary)
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [])

  const save = async (libraryId: string, field: 'audio_language' | 'subtitle_language', value: string) => {
    const previous = overrides[libraryId]
    const stored = field === 'subtitle_language' ? (value === 'inherit' ? null : value) : value || null
    setOverrides((prev) => ({
      ...prev,
      [libraryId]: { ...prev[libraryId], library_id: libraryId, [field]: stored },
    }))
    try {
      await api.put(`/me/library-languages/${libraryId}`, { [field]: value })
    } catch {
      setOverrides((prev) => ({ ...prev, [libraryId]: previous ?? { library_id: libraryId } }))
      toast.error('common.saveFailed')
    }
  }

  if (libraries.length === 0) return null

  const languageEntries = (list: LanguageOption[]) =>
    list.map((option) => (
      <option key={option.code} value={option.code}>
        {option.label}
      </option>
    ))

  return (
    <RowGroup title={t('userSettings.libraryOverrides')}>
      {libraries.map((library) => (
        <div key={library.id} className="grid items-center gap-3 py-2 sm:grid-cols-[minmax(0,1fr)_12rem_12rem]">
          <span className="truncate text-sm font-medium">{library.name}</span>
          <Select
            value={overrides[library.id]?.audio_language ?? ''}
            onChange={(e) => void save(library.id, 'audio_language', e.target.value)}
            aria-label={t('userSettings.preferredAudio')}
          >
            <option value="">{t('userSettings.libraryAudioInherit')}</option>
            <option value={ORIGINAL_AUDIO}>{t('common.originalLanguage')}</option>
            {languageEntries(contentLanguages.audio)}
          </Select>
          <Select
            value={overrides[library.id]?.subtitle_language ?? 'inherit'}
            onChange={(e) => void save(library.id, 'subtitle_language', e.target.value)}
            aria-label={t('userSettings.preferredSubtitles')}
          >
            <option value="inherit">{t('userSettings.librarySubtitleInherit')}</option>
            <option value="">{t('player.subtitlesOff')}</option>
            {languageEntries(contentLanguages.subtitle)}
          </Select>
        </div>
      ))}
    </RowGroup>
  )
}
