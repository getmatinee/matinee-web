// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Gradient icon tile for lists and playlists without artwork

import type { ReactNode } from 'react'
import { cn } from '@/lib/cn'

export function IconTile({ icon, className }: { icon: ReactNode; className?: string }) {
  return (
    <span
      className={cn(
        'rounded-card bg-gradient-to-br from-primary-tint-40 to-primary-tint-10 flex items-center justify-center',
        className,
      )}
    >
      {icon}
    </span>
  )
}
