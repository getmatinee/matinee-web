// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Puts the filters of an insights page into the row of its tabs

import { createPortal } from 'react-dom'
import type { ReactNode } from 'react'

export function PageFilters({ slot, children }: { slot: HTMLElement | null; children: ReactNode }) {
  return slot && createPortal(children, slot)
}
