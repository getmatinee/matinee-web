// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// App-lifetime registration for matinee:// deep links

import { App } from '@capacitor/app'
import { logNative } from '@/lib/native/debugLog'

let handler: ((path: string) => void) | null = null
let registered = false
let registering = false
let pendingPath: string | null = null

// "matinee://music/detail?id=1" becomes "/music/detail?id=1", and anything else null
function deepLinkPath(url: string): string | null {
  const match = /^matinee:\/\/(.*)$/i.exec(url.trim())
  if (!match) return null
  const rest = match[1].replace(/^\/+/, '')
  if (rest.includes('://')) return null
  return '/' + rest
}

export function setDeepLinkHandler(h: ((path: string) => void) | null): void {
  handler = h
  if (h && pendingPath) {
    const path = pendingPath
    pendingPath = null
    h(path)
  }
}

function dispatch(path: string): void {
  if (handler) handler(path)
  else pendingPath = path
}

// Safe on every provider mount and a no-op on the web
export function initDeepLinks(): void {
  if (registered || registering) return
  if (typeof window === 'undefined' || !window.Capacitor?.isNativePlatform?.()) return
  registering = true
  App.addListener('appUrlOpen', (event) => {
    const path = deepLinkPath(event.url)
    logNative(`appUrlOpen url=${event.url} path=${path ?? 'ignored'}`)
    if (path) dispatch(path)
  })
    .then(() => {
      registered = true
      logNative('appUrlOpen listener registered (boot)')
    })
    .catch((err) => {
      registering = false
      logNative(`appUrlOpen addListener FAILED: ${err}`)
    })
  // Cold start through a link fires no appUrlOpen, the launch URL carries it instead
  void App.getLaunchUrl()
    .then((launch) => {
      const path = launch?.url ? deepLinkPath(launch.url) : null
      if (path) dispatch(path)
    })
    .catch(() => {})
}
