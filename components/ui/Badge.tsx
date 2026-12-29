// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Short status word in its tone colour without a pill, where neutral reads as caption text
import type { ReactNode } from 'react'
import { cn } from '@/lib/cn'

export type BadgeTone = 'neutral' | 'accent' | 'success' | 'danger' | 'warning'

const TONES: Record<BadgeTone, string> = {
  neutral: 'text-ink-70',
  accent: 'text-primary-300',
  success: 'text-success-300',
  danger: 'text-danger-300',
  warning: 'text-warning-300',
}

export function Badge({
  tone = 'neutral',
  className = '',
  title,
  children,
}: {
  tone?: BadgeTone
  className?: string
  title?: string
  children: ReactNode
}) {
  return (
    <span
      title={title || undefined}
      className={cn(
        'inline-flex items-center gap-1 text-xs font-medium',
        TONES[tone],
        className,
      )}
    >
      {children}
    </span>
  )
}
