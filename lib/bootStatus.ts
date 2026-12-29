// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

export type BootStatus = { kind: 'ready'; needsSetup: boolean } | { kind: 'wait' } | { kind: 'offline' }

export function resolveBootStatus(data: { needs_setup?: unknown } | null, native: boolean): BootStatus {
  if (data) return { kind: 'ready', needsSetup: Boolean(data.needs_setup) }
  return native ? { kind: 'offline' } : { kind: 'wait' }
}

const RETRY_STEP_MS = 2000
const RETRY_CAP_MS = 10000

export function statusRetryDelayMs(attempt: number): number {
  return Math.min(RETRY_STEP_MS * Math.max(1, attempt), RETRY_CAP_MS)
}

export function reloadAfterWait(attempts: number, native: boolean): boolean {
  return attempts > 0 && !native
}
