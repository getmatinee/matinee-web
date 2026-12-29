// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Invisible admin-only component that turns the backend warnings and errors on the alerts feed into toasts

'use client'

import { useEffect, useRef } from 'react'
import { useAuth } from '@/contexts/AuthContext'
import { canManageContent } from '@/lib/contentAccess'
import { useOffline } from '@/lib/offline/OfflineProvider'
import { useToast } from '@/lib/useToast'
import { useAlertsFeed, type AlertEntry } from '@/lib/alertsFeed'

const MIN_TOAST_GAP_MS = 4000

export default function AdminAlerts() {
  const { user, account } = useAuth()
  const { isOffline } = useOffline()
  const { error, warning, success, errorMessage, warningMessage, successMessage } = useToast()
  const { alerts } = useAlertsFeed(canManageContent(user, account) && !isOffline)

  const lastShownAt = useRef(0)
  const seen = useRef<Set<string>>(new Set())
  const suppressed = useRef(0)
  const flushTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => {
    const show = (entry: AlertEntry) => {
      if (!entry?.message) return
      const key = `${entry.timestamp}|${entry.message}`
      if (seen.current.has(key)) return
      if (seen.current.size > 1000) seen.current.clear()
      seen.current.add(key)

      const now = Date.now()
      if (now - lastShownAt.current < MIN_TOAST_GAP_MS) {
        suppressed.current += 1
        if (!flushTimer.current) {
          flushTimer.current = setTimeout(() => {
            flushTimer.current = null
            const n = suppressed.current
            suppressed.current = 0
            if (n > 0) {
              lastShownAt.current = Date.now()
              warning(n === 1 ? 'alerts.moreIssue' : 'alerts.moreIssues', { count: String(n) })
            }
          }, MIN_TOAST_GAP_MS)
        }
        return
      }
      lastShownAt.current = now
      if (entry.code) {
        if (entry.level === 'error') error(entry.code, entry.params)
        else if (entry.level === 'info') success(entry.code, entry.params)
        else warning(entry.code, entry.params)
      } else if (entry.level === 'error') {
        errorMessage(entry.message)
      } else if (entry.level === 'info') {
        successMessage(entry.message)
      } else {
        warningMessage(entry.message)
      }
    }
    for (const entry of alerts) show(entry)
  }, [alerts, error, warning, success, errorMessage, warningMessage, successMessage])

  useEffect(
    () => () => {
      if (flushTimer.current) clearTimeout(flushTimer.current)
    },
    [],
  )

  return null
}
