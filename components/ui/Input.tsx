// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// The text input, select and textarea primitives, sharing one surface style
import type { Ref, InputHTMLAttributes, SelectHTMLAttributes, TextareaHTMLAttributes } from 'react'
import { cn } from '@/lib/cn'
import { useFieldId } from '@/lib/useFieldId'

const CONTROL =
  'bg-fill border border-line rounded-control px-3 py-2 text-white placeholder:text-ink-40 focus:outline-none focus:border-primary-edge-60 transition disabled:opacity-50'

type WithWidth = { fullWidth?: boolean }

type InputProps = InputHTMLAttributes<HTMLInputElement> & WithWidth & { ref?: Ref<HTMLInputElement> }

export function Input({ className = '', fullWidth = true, id, ref, ...props }: InputProps) {
  const fieldId = useFieldId(id)
  return <input ref={ref} id={fieldId} className={cn(fullWidth && 'w-full', CONTROL, className)} {...props} />
}

type SelectProps = SelectHTMLAttributes<HTMLSelectElement> & WithWidth & { ref?: Ref<HTMLSelectElement> }

export function Select({ className = '', fullWidth = true, children, id, ref, ...props }: SelectProps) {
  const fieldId = useFieldId(id)
  return (
    <select ref={ref} id={fieldId} className={cn(fullWidth && 'w-full', CONTROL, className)} {...props}>
      {children}
    </select>
  )
}

type TextareaProps = TextareaHTMLAttributes<HTMLTextAreaElement> & WithWidth & { ref?: Ref<HTMLTextAreaElement> }

export function Textarea({ className = '', fullWidth = true, id, ref, ...props }: TextareaProps) {
  const fieldId = useFieldId(id)
  return <textarea ref={ref} id={fieldId} className={cn(fullWidth && 'w-full', CONTROL, className)} {...props} />
}
