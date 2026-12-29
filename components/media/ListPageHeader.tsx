// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Header of the library and list pages with the title and count, an optional tab strip and the filter controls

import type { ReactNode } from 'react'
import { cn } from '@/lib/cn'
import { DisplayTitle } from '@/components/ui/Typography'

export function ListPageHeader({
  title,
  count,
  tabs,
  controls,
  className = '',
}: {
  title: ReactNode
  count?: ReactNode
  tabs?: ReactNode
  controls?: ReactNode
  className?: string
}) {
  return (
    <div className={cn('flex flex-col gap-4 sm:flex-row sm:flex-wrap sm:items-center', className)}>
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 min-w-0">
        <DisplayTitle className="max-w-full break-words">{title}</DisplayTitle>
        {count && <span className="body-secondary whitespace-nowrap">{count}</span>}
      </div>
      {tabs && <div className="min-w-0 sm:shrink-0">{tabs}</div>}
      {controls && (
        <div className="flex w-full min-w-0 items-center gap-3 sm:ml-auto sm:w-auto [&>select]:min-w-0 [&>select]:flex-1 sm:[&>select]:flex-none">
          {controls}
        </div>
      )}
    </div>
  )
}
