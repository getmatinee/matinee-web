// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Disc heading inside an album or audiobook track list, rendered as an li so it sits in the same ol as the tracks

'use client'

import { useTranslation } from '@/lib/i18n'

export default function DiscHeaderRow({ disc, first }: { disc: number; first: boolean }) {
  const { t } = useTranslation()
  return (
    <li className={`px-2 pb-2 text-sm font-semibold text-ink-80 ${first ? 'pt-1' : 'pt-8'}`}>
      {t('musicAlbum.discN', { n: String(disc) })}
    </li>
  )
}
