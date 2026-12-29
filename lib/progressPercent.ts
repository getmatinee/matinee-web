// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// The progress share that every poster and continue-watching card draws as its bar

export interface ProgressFacts {
  progress_percent?: number | null
  current_time_seconds?: number
  duration_seconds?: number
}

// From 0 to 100. The server's own percent wins over position by duration
export function progressPercent(state?: ProgressFacts): number {
  if (!state) return 0
  if (state.progress_percent != null && state.progress_percent > 0) {
    return Math.min(state.progress_percent, 100)
  }
  const current = state.current_time_seconds ?? 0
  const duration = state.duration_seconds ?? 0
  if (duration <= 0 || current <= 0) return 0
  return Math.min((current / duration) * 100, 100)
}
