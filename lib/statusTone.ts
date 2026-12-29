// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Maps a job/download/media status string to a shared Badge tone

import type { BadgeTone } from '@/components/ui/Badge'

const TONES: Record<string, BadgeTone> = {
  completed: 'success',
  success: 'success',
  ready: 'success',
  done: 'success',
  running: 'accent',
  downloading: 'accent',
  active: 'accent',
  queued: 'accent',
  pending: 'neutral',
  idle: 'neutral',
  paused: 'neutral',
  partial: 'warning',
  failed: 'danger',
  error: 'danger',
  cancelled: 'danger',
}

export function statusTone(status?: string | null): BadgeTone {
  return (status && TONES[status.toLowerCase()]) || 'neutral'
}
