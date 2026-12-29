// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Stand-in for missing artwork inside a positioned cover frame, the grey logo and from 120 px of cover width the no-image label under it

'use client'

import { useTranslation } from '@/lib/i18n'

// Named by alt like the picture it replaces, and hidden when alt is empty
export default function CoverPlaceholder({ alt = '' }: { alt?: string }) {
  const { t } = useTranslation()
  return (
    <span
      role={alt ? 'img' : undefined}
      aria-label={alt || undefined}
      aria-hidden={alt ? undefined : true}
      className="@container absolute inset-0 flex flex-col items-center justify-center gap-2"
    >
      <span className="cover-mark" />
      <span className="hidden max-w-full truncate px-2 caption @min-[120px]:block">{t('common.noImage')}</span>
    </span>
  )
}
