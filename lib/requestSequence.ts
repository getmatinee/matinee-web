// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Ordering guard for overlapping requests, where only the newest ticket may commit so a slow early answer never overwrites a later one

export interface RequestSequence {
  next: () => number
  isCurrent: (ticket: number) => boolean
}

export function createRequestSequence(): RequestSequence {
  let latest = 0
  return {
    next: () => ++latest,
    isCurrent: (ticket) => ticket === latest,
  }
}
