// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Sticky banner shown below the top bar while the app is offline

'use client'

import { FiWifiOff } from 'react-icons/fi'
import { useOffline } from '@/lib/offline/OfflineProvider'
import { useTranslation } from '@/lib/i18n'

export default function OfflineBanner() {
  const { isOffline } = useOffline()
  const { t } = useTranslation()

  if (!isOffline) return null

  // z-30 sits above page content but below the z-40 header, whose dropdowns must open above this banner
  return (
    <div className="sticky top-0 z-30 flex items-center justify-center gap-2 px-4 py-2 bg-warning-tint-15 border-b border-warning-tint-30 text-warning-200 text-sm backdrop-blur">
      <FiWifiOff className="w-4 h-4 shrink-0" />
      {t('offline.banner')}
    </div>
  )
}
