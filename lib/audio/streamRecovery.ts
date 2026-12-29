// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Decides whether the html engine retries a stream failure now, waits out the throttle window first or gives up

export type RecoveryStep = { kind: 'retry' } | { kind: 'wait'; ms: number } | { kind: 'give-up' }

export const RECOVER_MAX_ATTEMPTS = 8
export const RECOVER_WINDOW_MS = 5000
export const RECOVER_WINDOW_MAX_MS = 20000

// Failure inside the last attempt's window is deferred to its end, and the window grows per attempt so the ladder outlives a server restart
export function recoveryStep(
  attempts: number,
  lastAttemptAt: number,
  now: number,
  limits: { maxAttempts?: number; windowMs?: number; maxWindowMs?: number } = {},
): RecoveryStep {
  const maxAttempts = limits.maxAttempts ?? RECOVER_MAX_ATTEMPTS
  const maxWindowMs = limits.maxWindowMs ?? RECOVER_WINDOW_MAX_MS
  const windowMs = Math.min((limits.windowMs ?? RECOVER_WINDOW_MS) * Math.max(1, attempts), maxWindowMs)
  const wait = windowMs - (now - lastAttemptAt)
  if (lastAttemptAt > 0 && wait > 0) return { kind: 'wait', ms: wait }
  if (attempts >= maxAttempts) return { kind: 'give-up' }
  return { kind: 'retry' }
}
