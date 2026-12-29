// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// One option of a radio list with its explanation under the title, stacked by callers in a radiogroup
import type { InputHTMLAttributes, ReactNode } from 'react'
import { cn } from '@/lib/cn'

export function RadioRow({
  title,
  hint,
  icon,
  tone = 'default',
  className = '',
  ...props
}: Omit<InputHTMLAttributes<HTMLInputElement>, 'type' | 'title'> & {
  title: ReactNode
  hint?: ReactNode
  icon?: ReactNode
  tone?: 'default' | 'danger'
}) {
  return (
    <label className={cn('flex cursor-pointer items-start gap-3 py-3', props.disabled && 'cursor-default opacity-50', className)}>
      <input type="radio" className="mt-1 size-4 shrink-0 accent-primary-500" {...props} />
      {icon && <span className="mt-0.5 shrink-0 text-ink-50">{icon}</span>}
      <span className="min-w-0">
        <span className={cn('block text-sm font-medium', tone === 'danger' && 'text-danger-300')}>{title}</span>
        {hint && <span className="hint block">{hint}</span>}
      </span>
    </label>
  )
}
