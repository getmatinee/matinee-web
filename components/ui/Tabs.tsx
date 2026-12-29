// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Text tabs driven by an active id, underline for a page or dialog head and soft for a quieter filter

'use client'

import { useEffect, useRef, type ReactNode } from 'react'
import Link from 'next/link'
import { cn } from '@/lib/cn'

export interface TabItem {
  id: string
  label: ReactNode
  href?: string
  disabled?: boolean
}

export type TabsVariant = 'underline' | 'soft'

const CONTAINERS: Record<TabsVariant, string> = {
  soft: 'flex gap-1 overflow-x-auto scrollbar-hide',
  underline: 'flex gap-6 overflow-x-auto scrollbar-hide',
}

function tabItemClass(variant: TabsVariant, active: boolean): string {
  if (variant === 'underline') {
    return cn(
      'flex items-center gap-2 whitespace-nowrap py-3 text-sm font-medium transition-colors border-b-2 -mb-px',
      active ? 'text-primary-300 border-primary-300' : 'text-ink-70 border-transparent hover:text-white',
    )
  }
  return cn(
    'flex items-center gap-2 whitespace-nowrap px-3 py-1.5 rounded-control text-sm font-medium transition-colors',
    active ? 'bg-fill-2 text-white' : 'text-ink-70 hover:text-white',
  )
}

export function Tabs({
  items,
  active,
  onChange,
  variant = 'underline',
  rule = true,
  className = '',
}: {
  items: TabItem[]
  active: string
  onChange?: (id: string) => void
  variant?: TabsVariant
  rule?: boolean
  className?: string
}) {
  const rowRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const row = rowRef.current
    const tab = row?.querySelector<HTMLElement>('[aria-current=page], [aria-pressed=true]')
    if (!row || !tab) return
    const center = () => {
      row.scrollLeft += tab.getBoundingClientRect().left - row.getBoundingClientRect().left - (row.clientWidth - tab.offsetWidth) / 2
    }
    center()
    // Labels are measured again with the web font, which is wider than the fallback
    void document.fonts.ready.then(center)
  }, [active, items.length])

  return (
    <div ref={rowRef} className={cn(CONTAINERS[variant], variant === 'underline' && rule && 'border-b border-line', className)}>
      {items.map((tab) =>
        tab.href ? (
          <Link
            key={tab.id}
            href={tab.href}
            aria-current={active === tab.id ? 'page' : undefined}
            className={tabItemClass(variant, active === tab.id)}
          >
            {tab.label}
          </Link>
        ) : (
          <button
            key={tab.id}
            type="button"
            aria-pressed={active === tab.id}
            disabled={tab.disabled}
            onClick={() => onChange?.(tab.id)}
            className={cn(tabItemClass(variant, active === tab.id), 'disabled:cursor-default disabled:opacity-40')}
          >
            {tab.label}
          </button>
        ),
      )}
    </div>
  )
}
