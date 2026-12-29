// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Toast notification queue, context and the portal-rendered toast stack
'use client'

import { createContext, useContext, useState, useCallback, useEffect, ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { FiX } from 'react-icons/fi'
import { IconButton } from '@/components/ui/Button'
import { cn } from '@/lib/cn'
import { useTranslation } from '@/lib/i18n'

export type NotificationType = 'success' | 'error' | 'info' | 'warning'
interface Notification {
  id: string
  type: NotificationType
  message: string
  duration?: number
}

type ShowNotification = (type: NotificationType, message: string, duration?: number) => void

export const TOAST_DURATION_MS = 3500
export const WARNING_TOAST_DURATION_MS = 6000
export const ERROR_TOAST_DURATION_MS = 9000

// Carries only the stable show function, so a toast coming or going re-renders the stack and not every caller
const NotificationContext = createContext<ShowNotification | undefined>(undefined)

export function NotificationProvider({ children }: { children: ReactNode }) {
  const [notifications, setNotifications] = useState<Notification[]>([])
  const [mounted, setMounted] = useState(false)

  useEffect(() => {
    setMounted(true)
  }, [])

  const showNotification = useCallback((type: NotificationType, message: string, duration = TOAST_DURATION_MS) => {
    const id = Math.random().toString(36).substring(2, 9)
    const notification: Notification = { id, type, message, duration }

    setNotifications((prev) => [...prev, notification])

    if (duration > 0) {
      setTimeout(() => {
        setNotifications((prev) => prev.filter((n) => n.id !== id))
      }, duration)
    }
  }, [])

  const removeNotification = useCallback((id: string) => {
    setNotifications((prev) => prev.filter((n) => n.id !== id))
  }, [])

  return (
    <NotificationContext.Provider value={showNotification}>
      {children}
      {mounted && createPortal(
        <NotificationContainer notifications={notifications} onRemove={removeNotification} />,
        document.body,
      )}
    </NotificationContext.Provider>
  )
}

export function useShowNotification(): ShowNotification {
  const showNotification = useContext(NotificationContext)
  if (!showNotification) {
    throw new Error('useShowNotification must be used within NotificationProvider')
  }
  return showNotification
}

function NotificationContainer({ notifications, onRemove }: { notifications: Notification[]; onRemove: (id: string) => void }) {
  return (
    <div
      className="theme-dark pointer-events-none flex flex-col items-end gap-1.5"
      style={{
        position: 'fixed',
        top: 'max(1rem, calc(var(--safe-area-top) + 0.25rem))',
        right: 'max(1rem, var(--safe-area-right))',
        zIndex: 2147483647,
      }}
    >
      {notifications.map((notification) => (
        <NotificationItem key={notification.id} notification={notification} onRemove={onRemove} />
      ))}
    </div>
  )
}

const TONES: Record<NotificationType, string> = {
  success: 'text-white',
  info: 'text-white',
  warning: 'text-warning-300',
  error: 'text-danger-300',
}

// Set like a line of subtitles. Only a problem has a close button, because the rest leaves within seconds
function NotificationItem({ notification, onRemove }: { notification: Notification; onRemove: (id: string) => void }) {
  const { t } = useTranslation()
  const problem = notification.type === 'warning' || notification.type === 'error'
  return (
    <div
      role="alert"
      className="pointer-events-auto flex max-w-[min(36rem,calc(100vw-2rem))] items-center gap-2 rounded-sm bg-black px-3.5 py-1.5"
      style={{ animation: 'slideIn 0.3s ease-out' }}
    >
      <p className={cn('min-w-0 break-words text-base font-medium leading-snug sm:text-lg sm:leading-snug', TONES[notification.type])}>{notification.message}</p>
      {problem && (
        <IconButton size="sm" onClick={() => onRemove(notification.id)} className="-mr-2 shrink-0" aria-label={t('common.close')}>
          <FiX className="size-4" />
        </IconButton>
      )}
    </div>
  )
}
