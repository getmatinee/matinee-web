// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Shared index card for watchlist lists and music playlists
import type { ReactNode } from 'react'
import { cn } from '@/lib/cn'

export function ListCard({
  cover,
  name,
  meta,
  onOpen,
  className = '',
}: {
  cover: ReactNode
  name: string
  meta: ReactNode
  onOpen: () => void
  className?: string
}) {
  return (
    <button onClick={onOpen} className={cn('w-full text-left group', className)}>
      <span className="relative block rounded-card overflow-hidden">
        <span className="block group-hover:scale-105 transition-transform will-change-transform">{cover}</span>
        <span className="absolute inset-0 bg-transparent group-hover:bg-scrim-40 transition-colors pointer-events-none" />
      </span>
      <span className="block mt-2 h-10 overflow-hidden">
        <span className="block text-sm font-semibold line-clamp-1 group-hover:text-primary-300 transition-colors">
          {name}
        </span>
        <span className="mt-0.5 flex flex-wrap items-center gap-1.5 caption">{meta}</span>
      </span>
    </button>
  )
}
