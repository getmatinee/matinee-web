// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Client contract for per-device kids mode, with an exit PIN of 4 to 6 digits submitted automatically at full length

import { api, getSessionScope, invalidateApiCache } from '@/lib/api'
import { isNativeApp } from '@/lib/runtimeConfig'
import { getKidsPolicy, kidsSettingsFrom, rememberKidsPolicy } from '@/lib/offline/kidsPolicy'

export const KIDS_PIN_MIN = 4
export const KIDS_PIN_MAX = 6

export interface KidsAccountState {
  kidsProfileEnabled: boolean
  kidsModeActive: boolean
}

export async function activateKidsMode(): Promise<unknown> {
  const result = await api.post('/me/kids/activate')
  const scope = getSessionScope()
  if (scope) rememberKidsPolicy(scope, { active: true })
  return result
}

export async function deactivateKidsMode(pin: string): Promise<unknown> {
  const result = await api.post('/me/kids/deactivate', { pin }, { skipAuthRedirect: true })
  const scope = getSessionScope()
  if (scope) rememberKidsPolicy(scope, { active: false })
  return result
}

// Kept on the device so an offline cold start still filters downloads. The account carries the limits even in kids mode
export function rememberAccountKids(scope: string, account: KidsAccountState, data: { kids_max_age?: unknown; kids_library_ids?: unknown } | null | undefined): void {
  const limits = kidsSettingsFrom(data?.kids_max_age, data?.kids_library_ids)
  rememberKidsPolicy(scope, { profileEnabled: account.kidsProfileEnabled, active: account.kidsModeActive, ...limits })
}

export function storedAccountKids(scope: string | null): KidsAccountState {
  const policy = getKidsPolicy(scope)
  return { kidsProfileEnabled: Boolean(policy?.profileEnabled), kidsModeActive: Boolean(policy?.active) }
}

// Pages fetch in effects that never re-run for a context change, so only a hard reload of home refreshes them. The native shell gets an event instead
export async function applyKidsModeChange(opts: {
  refreshAccount: () => Promise<void>
  push: (path: string) => void
}): Promise<void> {
  invalidateApiCache('')
  if (isNativeApp()) {
    await opts.refreshAccount()
    window.dispatchEvent(new CustomEvent('libraryChanged'))
    opts.push('/')
    return
  }
  // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- reload all account-scoped data after the access restrictions change
  window.location.assign('/')
}
