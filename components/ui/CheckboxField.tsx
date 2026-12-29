// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Labelled checkbox or switch with the control before its label, and as a settings row a switch at the right edge
import type { ReactNode, Ref } from 'react'
import { cn } from '@/lib/cn'
import { Checkbox } from '@/components/ui/Checkbox'
import type { CheckboxProps } from '@/components/ui/Checkbox'
import { Switch } from '@/components/ui/Switch'

export interface CheckboxFieldProps extends Omit<CheckboxProps, 'children'> {
  label: ReactNode
  description?: ReactNode
  variant?: 'inline' | 'row'
  control?: 'checkbox' | 'switch'
  trailing?: ReactNode
  labelTone?: 'default' | 'muted'
  labelClassName?: string
  ref?: Ref<HTMLInputElement>
}

export function CheckboxField({
  label,
  description,
  variant = 'inline',
  control,
  trailing,
  labelTone = 'default',
  className = '',
  labelClassName = '',
  disabled,
  ref,
  ...props
}: CheckboxFieldProps) {
  const isRow = variant === 'row'
  const alignTop = Boolean(description)
  const isSwitch = (control ?? (isRow ? 'switch' : 'checkbox')) === 'switch'
  const box = isSwitch
    ? <Switch ref={ref} disabled={disabled} {...props} />
    : <Checkbox ref={ref} disabled={disabled} className={cn('shrink-0', alignTop && 'mt-0.5')} {...props} />

  const tone = isRow ? 'font-medium' : labelTone === 'muted' ? 'text-ink-70' : 'text-ink-80'

  return (
    <label
      className={cn(
        'flex cursor-pointer',
        isSwitch ? 'gap-4' : 'gap-3',
        isRow && 'flex-row-reverse justify-between sm:gap-8',
        isRow && !disabled && 'setting-row',
        alignTop ? 'items-start' : 'items-center',
        disabled && 'opacity-50 cursor-not-allowed',
        className,
      )}
    >
      {box}
      <span className={cn('min-w-0', (isRow || Boolean(trailing)) && 'flex-1')}>
        <span className={cn('block text-sm', tone, isSwitch && alignTop && 'leading-6', labelClassName)}>{label}</span>
        {description && <span className={cn('block hint', isSwitch && 'max-w-prose')}>{description}</span>}
      </span>
      {trailing}
    </label>
  )
}
