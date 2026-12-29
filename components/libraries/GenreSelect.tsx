// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Genre filter of a listing page, offering only the genres its scope actually carries

'use client'

import { useEffect, useState } from 'react'
import { Select } from '@/components/ui/Input'
import { api } from '@/lib/api'
import { useTranslation } from '@/lib/i18n'

export interface GenreOption {
  id: string
  name: string
}

export interface GenreScope {
  type?: string
  library_id?: string
}

export function useGenreOptions(scope: GenreScope | null): GenreOption[] {
  const [genres, setGenres] = useState<GenreOption[]>([])
  const type = scope?.type
  const libraryId = scope?.library_id
  useEffect(() => {
    if (!type && !libraryId) {
      setGenres([])
      return
    }
    let cancelled = false
    api
      .get('/genres', { params: { ...(type ? { type } : {}), ...(libraryId ? { library_id: libraryId } : {}) } })
      .then(({ data }) => {
        if (!cancelled) setGenres(Array.isArray(data) ? data : [])
      })
      .catch(() => {
        if (!cancelled) setGenres([])
      })
    return () => {
      cancelled = true
    }
  }, [type, libraryId])
  return genres
}

interface GenreSelectProps {
  genres: GenreOption[]
  value: string | null
  onChange: (value: string) => void
}

export default function GenreSelect({ genres, value, onChange }: GenreSelectProps) {
  const { t } = useTranslation()
  if (genres.length === 0) return null
  return (
    <Select fullWidth={false} value={value ?? ''} onChange={(e) => onChange(e.target.value)}>
      <option value="">{t('mediaList.allGenres')}</option>
      {genres.map((g) => (
        <option key={g.id} value={g.name}>{g.name}</option>
      ))}
    </Select>
  )
}
