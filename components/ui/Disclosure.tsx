// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Expand and collapse controls, a whole-row DisclosureRow and a DisclosureButton for rows with a separate chevron
import type { ReactNode } from 'react'
import { FiChevronDown, FiChevronUp } from 'react-icons/fi'
import { cn } from '@/lib/cn'
import { IconButton, type IconButtonProps } from '@/components/ui/Button'

/** Buttons permit phrasing content only, so pass span children rather than div or p */
export function DisclosureRow({
  open,
  onClick,
  hoverFill = true,
  className = '',
  children,
}: {
  open: boolean
  onClick: () => void
  hoverFill?: boolean
  className?: string
  children: ReactNode
}) {
  return (
    <button
      type="button"
      aria-expanded={open}
      onClick={onClick}
      className={cn('w-full text-left flex items-center gap-3 px-2 py-3 rounded-control transition', hoverFill && 'hover:bg-fill', className)}
    >
      {children}
      <span className="ml-auto shrink-0 text-ink-70">
        {open ? <FiChevronUp className="w-4 h-4" /> : <FiChevronDown className="w-4 h-4" />}
      </span>
    </button>
  )
}

export function DisclosureButton({
  open,
  label,
  onClick,
  size = 'sm',
}: {
  open: boolean
  label: string
  onClick: () => void
  size?: IconButtonProps['size']
}) {
  return (
    <IconButton size={size} aria-label={label} aria-expanded={open} onClick={onClick}>
      {open ? <FiChevronUp /> : <FiChevronDown />}
    </IconButton>
  )
}
