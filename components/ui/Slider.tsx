// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Shared range slider for the players, either a wide seek bar or a compact volume control
import type { InputHTMLAttributes, Ref } from 'react'
import { cn } from '@/lib/cn'
import { useFieldId } from '@/lib/useFieldId'

const VARIANTS = {
  seek: 'flex-1 min-w-0 h-11',
  volume: 'w-24 h-1',
}

export interface SliderProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'type'> {
  variant?: keyof typeof VARIANTS
  ref?: Ref<HTMLInputElement>
}

export function Slider({ variant = 'seek', className = '', id, ref, ...props }: SliderProps) {
  const fieldId = useFieldId(id)
  return (
    <input
      ref={ref}
      id={fieldId}
      type="range"
      className={cn('accent-primary-500 cursor-pointer', VARIANTS[variant], className)}
      {...props}
    />
  )
}
