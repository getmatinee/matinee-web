// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Shared checkbox primitive using the native accent color
import type { InputHTMLAttributes, Ref } from 'react'
import { cn } from '@/lib/cn'
import { useFieldId } from '@/lib/useFieldId'

const TONES = {
  primary: 'accent-primary-500',
  danger: 'accent-danger-400',
}

export interface CheckboxProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'type'> {
  tone?: keyof typeof TONES
  ref?: Ref<HTMLInputElement>
}

export function Checkbox({ tone = 'primary', className = '', id, ref, ...props }: CheckboxProps) {
  const fieldId = useFieldId(id)
  return (
    <input ref={ref} id={fieldId} type="checkbox" className={cn('w-4 h-4 rounded', TONES[tone], className)} {...props} />
  )
}
