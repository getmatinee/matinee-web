// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Pause before the next server check while the app is offline, short at first since most drops last seconds

const PROBE_DELAYS_MS = [2000, 5000, 10000, 20000]
const MAX_PROBE_DELAY_MS = 30000

export function nextProbeDelay(attempt: number): number {
  return PROBE_DELAYS_MS[attempt] ?? MAX_PROBE_DELAY_MS
}
