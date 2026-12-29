// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Runtime configuration of the native shell, which talks to a user-entered server URL while the web app talks to its own origin

declare global {
  interface Window {
    Capacitor?: {
      isNativePlatform?: () => boolean
      convertFileSrc?: (path: string) => string
    }
  }
}

const SERVER_URL_KEY = 'serverBaseUrl'

// Reads window, so components defer calls to an effect for the static prerender and first client render to agree
export function isNativeApp(): boolean {
  return typeof window !== 'undefined' && Boolean(window.Capacitor?.isNativePlatform?.())
}

export function getServerBaseUrl(): string | null {
  if (typeof window === 'undefined') return null
  return localStorage.getItem(SERVER_URL_KEY)
}

export function setServerBaseUrl(url: string): string {
  const normalized = url.trim().replace(/\/+$/, '').replace(/\/api$/, '')
  localStorage.setItem(SERVER_URL_KEY, normalized)
  return normalized
}
