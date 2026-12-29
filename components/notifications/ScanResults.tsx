// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Invisible component that says how a scan ended to the administrator who asked for it, on whatever page that is

'use client'

import { useEffect, useSyncExternalStore } from 'react'
import { useAuth } from '@/contexts/AuthContext'
import { canManageContent } from '@/lib/contentAccess'
import { useTranslation } from '@/lib/i18n'
import { useJobsFeed } from '@/lib/jobsFeed'
import { requestedScans, scanEndText, subscribeRequestedScans, takeEndedScans } from '@/lib/libraryScan'
import { useOffline } from '@/lib/offline/OfflineProvider'
import { useToast } from '@/lib/useToast'

export default function ScanResults() {
  const { user, account } = useAuth()
  const { isOffline } = useOffline()
  const { t } = useTranslation()
  const { successMessage, errorMessage } = useToast()
  const { jobs } = useJobsFeed(canManageContent(user, account) && !isOffline)
  const requested = useSyncExternalStore(subscribeRequestedScans, requestedScans, requestedScans)

  useEffect(() => {
    for (const job of takeEndedScans(jobs)) {
      const end = scanEndText(job, t)
      if (end?.tone === 'success') successMessage(end.text)
      else if (end) errorMessage(end.text)
    }
  }, [jobs, requested, t, successMessage, errorMessage])

  return null
}
