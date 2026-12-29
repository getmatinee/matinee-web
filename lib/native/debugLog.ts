// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Remote breadcrumbs for the native shell, posted to the server's client-log endpoint since a user's phone has no debugger. Never throws

import { api, getAuthToken } from '@/lib/api'
import { getServerBaseUrl, isNativeApp } from '@/lib/runtimeConfig'

export function logNative(message: string): void {
  if (typeof window === 'undefined' || !isNativeApp()) return
  if (!getServerBaseUrl() || !getAuthToken()) return
  try {
    void api.post('/client-logs', { message: `[native] ${message}`, level: 'info' }).catch(() => {})
  } catch {}
}
