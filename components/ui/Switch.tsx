// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// On and off switch, the control the phone and TV apps use for a setting that takes effect by itself

import type { InputHTMLAttributes, Ref } from 'react'
import { cn } from '@/lib/cn'
import { useFieldId } from '@/lib/useFieldId'

export interface SwitchProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'type' | 'role'> {
  ref?: Ref<HTMLInputElement>
}

// The input stays a real checkbox, so forms, labels and change handlers treat it exactly like one
export function Switch({ className = '', id, ref, ...props }: SwitchProps) {
  const fieldId = useFieldId(id)
  return (
    <span className={cn('relative inline-flex h-6 w-10 shrink-0', className)}>
      <input ref={ref} id={fieldId} type="checkbox" role="switch" className="peer sr-only" {...props} />
      <span
        aria-hidden
        className="absolute inset-0 rounded-full bg-fill-3 transition-colors peer-checked:bg-primary-500 peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-primary-300 peer-disabled:opacity-50"
      />
      <span
        aria-hidden
        className="pointer-events-none absolute left-0.5 top-0.5 size-5 rounded-full bg-ink-80 shadow transition-transform peer-checked:translate-x-4 peer-checked:bg-on-primary"
      />
    </span>
  )
}
