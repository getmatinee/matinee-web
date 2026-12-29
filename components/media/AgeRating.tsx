// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Minimum age of a title as a boxed number, with the provider's label for the configured country as the tooltip

'use client'

import { useTranslation } from '@/lib/i18n'

interface AgeRatingProps {
  age?: number | null
  label?: string | null
}

export default function AgeRating({ age, label }: AgeRatingProps) {
  const { t } = useTranslation()
  if (age === null || age === undefined) return null
  const text = age > 0 ? t('detailCommon.minimumAge', { age: String(age) }) : t('detailCommon.noAgeRestriction')
  return (
    <span
      role="img"
      aria-label={text}
      title={label ? `${t('detailCommon.ageRating')} ${label}` : text}
      className="inline-flex h-6 min-w-6 items-center justify-center rounded-sm border-[1.5px] border-current px-1 text-sm font-bold leading-none tabular-nums"
    >
      {age}
    </span>
  )
}
