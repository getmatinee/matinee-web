// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Panel that hangs from the top bar below its button, with the button's part of the bar's edge lit while it is open
'use client'

import { useEffect, useRef, type ButtonHTMLAttributes, type ReactNode } from 'react'
import { cn } from '@/lib/cn'
import { SectionHeading } from '@/components/ui/Typography'

export const popoverActionClass = 'text-sm font-medium text-ink-60 hover:text-white transition-colors'

export const popoverPanelClass =
  'absolute inset-x-0 top-full z-50 flex flex-col overflow-hidden border-b border-line bg-surface shadow-2xl sheet-under-topbar sm:rounded-b-control sm:border-x'

export const popoverRowClass = 'flex items-center gap-3 px-4 py-2.5 transition-colors hover:bg-fill'

export const popoverFooterClass = 'flex shrink-0 items-center justify-between gap-3 border-t border-line px-4 py-3 transition-colors hover:bg-fill'

export function PopoverTrigger({ open, className = '', type = 'button', ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { open: boolean }) {
  return (
    <button
      type={type}
      aria-expanded={open}
      className={cn(
        'relative flex h-10 min-w-10 items-center justify-center gap-2 rounded-control text-sm font-medium transition-colors hover:text-white',
        open ? 'text-primary-300' : 'text-ink-70',
        className,
      )}
      {...props}
    />
  )
}

export function Popover({
  open,
  onOpenChange,
  trigger,
  title,
  action,
  footer,
  width = 'panel',
  children,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  trigger: ReactNode
  title?: string
  action?: ReactNode
  footer?: ReactNode
  width?: 'panel' | 'menu'
  children: ReactNode
}) {
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const onClickOutside = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        onOpenChange(false)
      }
    }
    document.addEventListener('mousedown', onClickOutside)
    return () => document.removeEventListener('mousedown', onClickOutside)
  }, [open, onOpenChange])

  return (
    <div className="flex h-full items-center sm:relative" ref={ref}>
      <div className="relative flex h-full items-center">
        {trigger}
        {open && <span aria-hidden className="absolute inset-x-0 -bottom-px z-[51] h-0.5 bg-primary-300" />}
      </div>
      {open && (
        <div className={cn(popoverPanelClass, 'sm:left-auto', width === 'panel' ? 'sm:w-96' : 'sm:w-52')}>
          {title != null && (
            <div className="flex shrink-0 items-baseline justify-between gap-3 px-4 pb-1 pt-4">
              <SectionHeading>{title}</SectionHeading>
              {action}
            </div>
          )}
          <div className="min-h-0 overflow-y-auto">{children}</div>
          {footer}
        </div>
      )}
    </div>
  )
}
