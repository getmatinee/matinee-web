// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Decides whether a redirect a plugin hands back may be followed, since it would open inside the Matinee origin

export function safeRedirect(target: string, base: string): string | null {
  try {
    const url = new URL(target, base)
    return url.protocol === 'http:' || url.protocol === 'https:' ? url.href : null
  } catch {
    return null
  }
}
