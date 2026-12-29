// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Best-effort local notifications for downloads that finish or fail in the background, which must never break the download pipeline

import { LocalNotifications } from '@capacitor/local-notifications'
import { Preferences } from '@capacitor/preferences'
import { isNativeApp } from '@/lib/runtimeConfig'
import { translateStatic } from '@/lib/i18n'

const PROMPTED_KEY = 'notifPermissionPrompted'

// Once only, since a user who denied can still enable notifications in the system settings
export async function requestNotificationPermissionOnce(): Promise<void> {
  if (!isNativeApp()) return
  try {
    const { value } = await Preferences.get({ key: PROMPTED_KEY })
    if (value) return
    const { display } = await LocalNotifications.checkPermissions()
    if (display === 'prompt' || display === 'prompt-with-rationale') {
      await LocalNotifications.requestPermissions()
    }
    await Preferences.set({ key: PROMPTED_KEY, value: '1' })
  } catch {
  }
}

// iOS only, where the native downloader posts with `extra: { matinee: 'downloads' }`. Android deep-links through its PendingIntent
export async function registerDownloadNotificationTapRoute(): Promise<void> {
  if (!isNativeApp()) return
  try {
    await LocalNotifications.addListener('localNotificationActionPerformed', (event) => {
      const extra = event.notification?.extra as { matinee?: unknown } | undefined | null
      if (extra?.matinee === 'downloads') {
        window.dispatchEvent(new CustomEvent('matinee:open-downloads'))
      }
    })
  } catch {}
}

async function notify(title: string, body: string): Promise<void> {
  if (!isNativeApp()) return
  try {
    const { display } = await LocalNotifications.checkPermissions()
    if (display !== 'granted') return
    await LocalNotifications.schedule({
      notifications: [
        {
          // Timestamp keeps ids unique enough without persisting a counter
          id: Date.now() % 2147483647,
          title,
          body,
        },
      ],
    })
  } catch {}
}

export function notifyDownloadReady(title: string, mediaType?: string): void {
  const bodyKey =
    mediaType === 'music' || mediaType === 'audiobook'
      ? 'notifications.downloadReadyBodyAudio'
      : 'notifications.downloadReadyBody'
  void notify(translateStatic('notifications.downloadReadyTitle'), translateStatic(bodyKey, { title }))
}

export function notifyDownloadFailed(title: string): void {
  void notify(
    translateStatic('downloads.failed'),
    translateStatic('notifications.downloadFailedBody', { title }),
  )
}
