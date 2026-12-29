// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Bounded checkbox list of libraries, shared by the kids profile and the admin access grants
'use client'

import { useTranslation } from '@/lib/i18n'
import { libraryTypeLabelKey } from '@/lib/mediaTypes'
import { CheckboxField } from '@/components/ui/CheckboxField'

export interface LibraryAccessItem {
  id: string
  name: string
  library_type: string
}

interface LibraryAccessListProps {
  libraries: LibraryAccessItem[]
  selectedIds: string[]
  onToggle: (id: string) => void
  disabled?: boolean
  emptyLabel: string
}

export function LibraryAccessList({ libraries, selectedIds, onToggle, disabled, emptyLabel }: LibraryAccessListProps) {
  const { t } = useTranslation()

  if (libraries.length === 0) {
    return <p className="caption py-2">{emptyLabel}</p>
  }

  return (
    <ul className="overflow-y-auto divide-y divide-line-subtle">
      {libraries.map((library) => (
        <li key={library.id}>
          <CheckboxField
            className="py-2"
            labelClassName="truncate"
            label={library.name}
            trailing={t(libraryTypeLabelKey(library.library_type)) === library.name ? undefined : <span className="caption shrink-0">{t(libraryTypeLabelKey(library.library_type))}</span>}
            checked={selectedIds.includes(library.id)}
            disabled={disabled}
            onChange={() => onToggle(library.id)}
          />
        </li>
      ))}
    </ul>
  )
}
