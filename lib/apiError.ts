// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Picks the user-facing message of a failed request, preferring the translation of the server's error code

export function getApiErrorMessage(
  error: unknown,
  fallback: string,
  translate?: (key: string) => string,
): string {
  if (typeof error === 'object' && error !== null && 'response' in error) {
    const response = (error as { response?: { data?: unknown } }).response
    const data = response?.data
    if (typeof data === 'object' && data !== null) {
      const payload = data as { error?: unknown; message?: unknown; code?: unknown }
      if (translate && typeof payload.code === 'string' && payload.code) {
        // An unknown key comes back unchanged, so fall through to the server text
        const translated = translate(payload.code)
        if (translated !== payload.code) return translated
      }
      if (typeof payload.error === 'string' && payload.error.trim()) {
        return payload.error
      }
      if (typeof payload.message === 'string' && payload.message.trim()) {
        return payload.message
      }
    }
  }

  // Axios transport messages such as "Network Error" are English and say nothing the fallback does not
  const transport = (error as { isAxiosError?: unknown } | null)?.isAxiosError === true
  if (error instanceof Error && !transport && error.message.trim()) {
    return error.message
  }

  return fallback
}

export function apiErrorCode(error: unknown): string | undefined {
  const code = (error as { response?: { data?: { code?: unknown } } } | null)?.response?.data?.code
  return typeof code === 'string' ? code : undefined
}

// Undefined means a network failure
export function apiErrorStatus(error: unknown): number | undefined {
  return (error as { response?: { status?: number } })?.response?.status
}

// Matinee words every refusal as JSON with an error string, while a proxy in front of a stopped server answers with a page of its own
export function isServerRefusal(error: unknown): boolean {
  const data = (error as { response?: { data?: unknown } } | null)?.response?.data
  return typeof data === 'object' && data !== null && typeof (data as { error?: unknown }).error === 'string'
}
