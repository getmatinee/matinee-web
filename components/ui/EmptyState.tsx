// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Centered placeholder for empty or loading sections, with an optional icon
import type { ReactNode } from 'react'
import { cn } from '@/lib/cn'

export function EmptyState({
  icon,
  className = '',
  children,
}: {
  icon?: ReactNode
  className?: string
  children: ReactNode
}) {
  return (
    <div className={cn('text-center py-12 body-secondary', className)}>
      {icon && <div className="mb-3 flex justify-center text-ink-30">{icon}</div>}
      {children}
    </div>
  )
}
