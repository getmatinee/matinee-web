// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Inline callout in a fixed set of tones, plus the danger callout with a retry button every failed load shows
import type { ReactNode } from 'react'
import { cn } from '@/lib/cn'
import { Button } from '@/components/ui/Button'

export type AlertTone = 'neutral' | 'accent' | 'success' | 'danger' | 'warning'

const TONES: Record<AlertTone, string> = {
  neutral: 'border-line bg-fill text-ink-70',
  accent: 'border-primary-tint-30 bg-primary-tint-10 text-primary-200',
  success: 'border-success-tint-30 bg-success-tint-10 text-success-200',
  danger: 'border-danger-tint-30 bg-danger-tint-10 text-danger-200',
  warning: 'border-warning-tint-30 bg-warning-tint-10 text-warning-200',
}

export function Alert({
  tone = 'neutral',
  className = '',
  children,
}: {
  tone?: AlertTone
  className?: string
  children: ReactNode
}) {
  return <div role={tone === 'danger' ? 'alert' : 'status'} className={cn('rounded-control border p-3 text-sm break-words', TONES[tone], className)}>{children}</div>
}

export function RetryAlert({
  retryLabel,
  onRetry,
  className = '',
  children,
}: {
  retryLabel: string
  onRetry?: () => void
  className?: string
  children: ReactNode
}) {
  return (
    <Alert tone="danger" className={cn('flex items-center justify-between gap-3', className)}>
      <span className="min-w-0">{children}</span>
      {onRetry && (
        <Button variant="secondary" size="sm" onClick={onRetry}>
          {retryLabel}
        </Button>
      )}
    </Alert>
  )
}
