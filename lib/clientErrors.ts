// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Sends the page's own script errors and unhandled rejections to the server log, leaving out what extensions and in-app browsers inject

import { api } from '@/lib/api'
import { getServerBaseUrl, isNativeApp } from '@/lib/runtimeConfig'

// Matinee ships every script under /_next/ on the page's own host. An injected script reports the page URL and a cross-origin one reports no file at all
export function isOwnScriptError(filename: string, page: { protocol: string; host: string }): boolean {
  return Boolean(filename) && filename.startsWith(`${page.protocol}//${page.host}/_next/`)
}

export function reportPageErrors(): () => void {
  const report = (message: string) => {
    if (isNativeApp() && !getServerBaseUrl()) return
    if (!localStorage.getItem('token')) return
    api.post('/client-logs', { message, level: 'error' }).catch(() => {})
  }
  const onError = (event: ErrorEvent) => {
    if (!isOwnScriptError(event.filename, window.location)) return
    report(`${event.message} at ${event.filename}:${event.lineno}`)
  }
  const onRejection = (event: PromiseRejectionEvent) => {
    const reason = event.reason as { code?: string } | undefined
    if (reason?.code === 'ERR_NO_SERVER') return
    report(String(event.reason))
  }
  window.addEventListener('error', onError)
  window.addEventListener('unhandledrejection', onRejection)
  return () => {
    window.removeEventListener('error', onError)
    window.removeEventListener('unhandledrejection', onRejection)
  }
}
