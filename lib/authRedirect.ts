// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Retains an internal destination through password and external-provider sign-in

const RETURN_KEY = 'matinee.auth.returnTo'
const INTERNAL_ORIGIN = 'https://matinee.invalid'
const AUTH_PATH = /^\/(login|register|reset-password|connect)(?:\/|$)/
const BACK_ROOT_PATHS = new Set(['/', '/connect', '/login'])

// Pages a signed-out visitor may open, which a signed-in one is sent away from
export function isAuthPath(pathname: string | null | undefined): boolean {
  return AUTH_PATH.test(pathname ?? '')
}

// First screens of the app, where the native back gesture offers to exit instead of navigating
export function isBackRootPath(pathname: string | null | undefined): boolean {
  return BACK_ROOT_PATHS.has(pathname ?? '')
}

export function safeAuthReturn(target: string | null | undefined): string {
  if (!target?.startsWith('/') || target.startsWith('//') || /[\\\u0000-\u0020]/.test(target)) return '/'
  try {
    const url = new URL(target, INTERNAL_ORIGIN)
    if (url.origin !== INTERNAL_ORIGIN || isAuthPath(url.pathname)) return '/'
    return `${url.pathname}${url.search}${url.hash}`
  } catch {
    return '/'
  }
}

export function loginPath(target: string): string {
  const path = safeAuthReturn(target)
  return path === '/' ? '/login' : `/login?returnTo=${encodeURIComponent(path)}`
}

export function authReturnPath(search: string): string {
  const requested = new URLSearchParams(search).get('returnTo')
  if (requested !== null) return safeAuthReturn(requested)
  try {
    return safeAuthReturn(sessionStorage.getItem(RETURN_KEY))
  } catch {
    return '/'
  }
}

export function rememberAuthReturn(path: string): void {
  try { sessionStorage.setItem(RETURN_KEY, safeAuthReturn(path)) } catch {}
}

export function clearAuthReturn(): void {
  try { sessionStorage.removeItem(RETURN_KEY) } catch {}
}
