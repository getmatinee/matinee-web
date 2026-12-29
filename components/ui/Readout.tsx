// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Row of server figures, each a caption label over a tabular value with an optional meter underneath
import type { ReactNode } from 'react'
import { cn } from '@/lib/cn'
import { ProgressBar } from '@/components/ui/ProgressBar'

export interface ReadoutItem {
  label: ReactNode
  value: ReactNode
  meter?: number
  hint?: ReactNode
}

const COLUMNS = {
  2: 'grid-cols-2',
  3: 'grid-cols-2 sm:grid-cols-3',
  4: 'grid-cols-2 sm:grid-cols-4',
  5: 'grid-cols-2 sm:grid-cols-3 lg:grid-cols-5',
  6: 'grid-cols-2 sm:grid-cols-3 xl:grid-cols-6',
}

export function Readout({
  items,
  columns = 6,
  className = '',
}: {
  items: ReadoutItem[]
  columns?: keyof typeof COLUMNS
  className?: string
}) {
  return (
    <dl className={cn('grid gap-x-8 gap-y-5', COLUMNS[columns], className)}>
      {items.map((item, index) => (
        <div key={index} className="min-w-0">
          <dt className="caption truncate">{item.label}</dt>
          <dd className="mt-0.5 text-xl font-semibold tabular-nums">{item.value}</dd>
          {item.meter !== undefined && <ProgressBar value={item.meter} height="xs" className="mt-2" />}
          {item.hint && <p className="hint">{item.hint}</p>}
        </div>
      ))}
    </dl>
  )
}
