// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Shared row button for menus and pick lists, full-width and left-aligned, with hover highlight
import type { ButtonHTMLAttributes } from 'react'
import { cn } from '@/lib/cn'

const TONES = {
  default: 'text-ink-80',
  primary: 'text-primary-300',
  danger: 'text-danger-300',
}

export interface MenuItemProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  tone?: keyof typeof TONES
  active?: boolean
  rounded?: boolean
}

// Reaches from edge to edge in a menu, the rounded form sits in the padding of a list
export function MenuItem({ tone = 'default', active = false, rounded = false, className = '', type = 'button', ...props }: MenuItemProps) {
  return (
    <button
      type={type}
      className={cn(
        'w-full text-left text-sm transition py-2 focus-visible:outline-none focus-visible:bg-fill-2',
        rounded ? 'rounded-control px-3' : 'px-4',
        active ? 'bg-primary-tint-20 text-primary-300' : cn(TONES[tone], 'hover:bg-fill'),
        className,
      )}
      {...props}
    />
  )
}
