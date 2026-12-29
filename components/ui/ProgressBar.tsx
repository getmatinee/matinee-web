// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Horizontal progress track with a filled bar, clamped to 0-100 percent
import { cn } from '@/lib/cn'

const HEIGHTS = {
  xs: 'h-1',
  sm: 'h-1.5',
  md: 'h-2',
}

export function ProgressBar({
  value,
  height = 'sm',
  className = '',
  barClassName = 'bg-primary-500',
}: {
  value: number
  height?: keyof typeof HEIGHTS
  className?: string
  barClassName?: string
}) {
  const pct = Math.max(0, Math.min(100, value))
  return (
    <div className={cn('rounded-full bg-fill-2 overflow-hidden', HEIGHTS[height], className)}>
      <div className={cn('h-full', barClassName)} style={{ width: `${pct}%` }} />
    </div>
  )
}
