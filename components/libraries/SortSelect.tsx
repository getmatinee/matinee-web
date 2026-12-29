// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Sort dropdown shared by the library grid pages

'use client'

import { LIBRARY_SORT_OPTIONS, type LibrarySortOption, type LibrarySortValue } from '@/lib/librarySort'
import { useTranslation } from '@/lib/i18n'
import { Select } from '@/components/ui/Input'

interface SortSelectProps {
  value: LibrarySortValue
  onChange: (value: LibrarySortValue) => void
  options?: LibrarySortOption[]
}

const SORT_LABEL_KEYS: Record<LibrarySortValue, string> = {
  title_asc: 'sortSelect.titleAsc',
  title_desc: 'sortSelect.titleDesc',
  created_at_desc: 'sortSelect.recentlyAdded',
  rating_desc: 'sortSelect.rating',
  release_desc: 'common.releaseDate',
}

export default function SortSelect({ value, onChange, options = LIBRARY_SORT_OPTIONS }: SortSelectProps) {
  const { t } = useTranslation()
  return (
    <Select
      value={value}
      onChange={(e) => onChange(e.target.value as LibrarySortValue)}
      aria-label={t('sortSelect.ariaLabel')}
      fullWidth={false}
    >
      {options.map((option) => (
        <option key={option.value} value={option.value}>
          {t(SORT_LABEL_KEYS[option.value])}
        </option>
      ))}
    </Select>
  )
}
