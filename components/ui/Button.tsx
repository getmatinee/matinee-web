// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Shared button primitives, a labelled Button and an icon-only IconButton on one variant palette
import type { ButtonHTMLAttributes, Ref } from 'react'
import { cn } from '@/lib/cn'
import { Spinner } from '@/components/ui/Spinner'

const BASE =
  'inline-flex items-center justify-center gap-2 rounded-control font-medium transition disabled:opacity-50 disabled:cursor-not-allowed disabled:pointer-events-none [&_svg]:size-4 [&_svg]:shrink-0'

type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'danger-solid' | 'on-art'

const VARIANTS: Record<ButtonVariant, string> = {
  primary: 'bg-primary-500 text-on-primary hover:bg-primary-400',
  secondary: 'bg-fill-2 text-white hover:bg-fill-3',
  ghost: 'text-ink-70 hover:bg-fill-2 hover:text-white',
  danger: 'bg-danger-tint-15 text-danger-300 hover:bg-danger-tint-20',
  'danger-solid': 'bg-danger-500 text-on-danger hover:bg-danger-400',
  'on-art': 'theme-dark bg-scrim-60 text-white backdrop-blur-sm hover:bg-scrim-80',
}

const SIZES = {
  sm: 'px-3 py-1.5 text-sm',
  md: 'px-4 py-2 text-sm',
  lg: 'px-5 py-2.5 text-sm',
  xl: 'px-6 py-3 text-base',
}

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant
  size?: keyof typeof SIZES
  fullWidth?: boolean
  loading?: boolean
  ref?: Ref<HTMLButtonElement>
}

export function Button({
    variant = 'secondary',
    size = 'md',
    fullWidth = false,
    loading = false,
    disabled,
    className = '',
  type = 'button',
  ref,
  children,
  ...props
}: ButtonProps) {
  return (
    <button
      ref={ref}
      type={type}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={cn(BASE, VARIANTS[variant], SIZES[size], fullWidth && 'w-full', className)}
      {...props}
    >
      <span className="relative inline-flex items-center justify-center gap-2">
        <span className={cn('inline-flex items-center gap-2', loading && 'invisible')}>{children}</span>
        {loading && (
          <span className="absolute inset-0 flex items-center justify-center">
            <Spinner size="sm" />
          </span>
        )}
      </span>
    </button>
  )
}

const ICON_SIZES = {
  sm: 'p-1.5',
  md: 'p-2',
  lg: 'p-2.5',
  xl: 'p-3',
}

export interface IconButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant
  size?: keyof typeof ICON_SIZES
  shape?: 'rounded' | 'circle'
  loading?: boolean
  ref?: Ref<HTMLButtonElement>
}

export function IconButton({
    variant = 'ghost',
    size = 'md',
    shape = 'rounded',
    loading = false,
    disabled,
    className = '',
  type = 'button',
  ref,
  children,
  title,
  'aria-label': ariaLabel,
  ...props
}: IconButtonProps) {
  return (
    <button
      ref={ref}
      type={type}
      title={title}
      aria-label={ariaLabel ?? title}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={cn(
        'inline-flex items-center justify-center transition disabled:opacity-50 disabled:cursor-not-allowed [&_svg]:shrink-0',
        VARIANTS[variant],
        ICON_SIZES[size],
        shape === 'circle' ? 'rounded-full' : 'rounded-control',
        className,
      )}
      {...props}
    >
      <span className="relative inline-flex items-center justify-center">
        <span className={cn('inline-flex items-center justify-center', loading && 'invisible')}>{children}</span>
        {loading && (
          <span className="absolute inset-0 flex items-center justify-center">
            <Spinner size="sm" />
          </span>
        )}
      </span>
    </button>
  )
}
