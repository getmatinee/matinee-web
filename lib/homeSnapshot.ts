// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Rows of the last complete home page, shown at once on the way back while the page asks again

import { getSessionScope } from '@/lib/api'
import { storedAccountKids } from '@/lib/kidsMode'

let last: { scope: string; rows: unknown } | null = null

// Names the account and its Kids mode, so neither ever sees the rows of the other, and null without a session
export function homeScope(): string | null {
  const session = getSessionScope()
  return session && `${session} ${storedAccountKids(session).kidsModeActive ? 'kids' : 'all'}`
}

// Rows asked for in one scope and answered in another belong to neither
export function rememberHome(scope: string | null, rows: unknown): void {
  last = scope && scope === homeScope() ? { scope, rows } : null
}

export function rememberedHome<T>(): T | null {
  return last && last.scope === homeScope() ? (last.rows as T) : null
}
