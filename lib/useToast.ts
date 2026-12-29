// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Translated toast helpers over the notification context

'use client'

import { useCallback, useMemo } from 'react'
import { ERROR_TOAST_DURATION_MS, TOAST_DURATION_MS, WARNING_TOAST_DURATION_MS, useShowNotification } from '@/contexts/NotificationContext'
import { useTranslation } from '@/lib/i18n'

export function useToast() {
  const { t } = useTranslation()
  const showNotification = useShowNotification()

  const success = useCallback(
    (key: string, vars?: Record<string, string>, duration = TOAST_DURATION_MS) => {
      showNotification('success', t(key, vars), duration)
    },
    [showNotification, t],
  )

  const error = useCallback(
    (key: string, vars?: Record<string, string>, duration = ERROR_TOAST_DURATION_MS) => {
      showNotification('error', t(key, vars), duration)
    },
    [showNotification, t],
  )

  const info = useCallback(
    (key: string, vars?: Record<string, string>, duration = TOAST_DURATION_MS) => {
      showNotification('info', t(key, vars), duration)
    },
    [showNotification, t],
  )

  const warning = useCallback(
    (key: string, vars?: Record<string, string>, duration = WARNING_TOAST_DURATION_MS) => {
      showNotification('warning', t(key, vars), duration)
    },
    [showNotification, t],
  )

  const successMessage = useCallback(
    (message: string, duration = TOAST_DURATION_MS) => {
      showNotification('success', message, duration)
    },
    [showNotification],
  )

  const errorMessage = useCallback(
    (message: string, duration = ERROR_TOAST_DURATION_MS) => {
      showNotification('error', message, duration)
    },
    [showNotification],
  )

  const warningMessage = useCallback(
    (message: string, duration = WARNING_TOAST_DURATION_MS) => {
      showNotification('warning', message, duration)
    },
    [showNotification],
  )

  return useMemo(
    () => ({ success, error, info, warning, successMessage, errorMessage, warningMessage }),
    [success, error, info, warning, successMessage, errorMessage, warningMessage],
  )
}
