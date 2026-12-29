// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Binding for the app-local LocalMedia plugin, which serves downloaded files to the web player with 64-bit byte ranges

import { Capacitor, registerPlugin } from '@capacitor/core'
import { OFFLINE_DIR } from '@/lib/native/capacitor'
import { isNativeApp } from '@/lib/runtimeConfig'

interface LocalMediaPlugin {
  urlFor(options: { path: string }): Promise<{ url: string }>
}

const LocalMedia = registerPlugin<LocalMediaPlugin>('LocalMedia')

const URL_FOR_TIMEOUT_MS = 3000

// Same rule the native side enforces, a relative path inside the offline folder without dot segments
export function localMediaPathAllowed(path: string): boolean {
  if (!path || path.startsWith('/') || path.includes('\\')) return false
  const segments = path.split('/')
  if (segments[0] !== OFFLINE_DIR || segments.length < 2) return false
  return segments.every((segment) => segment !== '' && segment !== '.' && segment !== '..')
}

// Null outside the app, without the plugin, or when it refuses or hangs, and callers then fall back to the Capacitor file URL
export async function localMediaUrl(path: string): Promise<string | null> {
  if (!isNativeApp() || !Capacitor.isPluginAvailable('LocalMedia') || !localMediaPathAllowed(path)) return null
  let timer: ReturnType<typeof setTimeout> | undefined
  const timeout = new Promise<null>((resolve) => { timer = setTimeout(() => resolve(null), URL_FOR_TIMEOUT_MS) })
  try {
    return await Promise.race([LocalMedia.urlFor({ path }).then(({ url }) => (typeof url === 'string' && url ? url : null)), timeout])
  } catch {
    return null
  } finally {
    clearTimeout(timer)
  }
}
