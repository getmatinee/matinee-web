// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// The one dark monospace pane for log output, always a dark island whatever the theme
import type { ReactNode, Ref, UIEventHandler } from 'react'
import { cn } from '@/lib/cn'

export function LogPane({
  ref,
  onScroll,
  maxHeight = '16rem',
  className = '',
  children,
}: {
  ref?: Ref<HTMLPreElement>
  onScroll?: UIEventHandler<HTMLPreElement>
  maxHeight?: string
  className?: string
  children: ReactNode
}) {
  return (
    <pre
      ref={ref}
      onScroll={onScroll}
      style={{ maxHeight }}
      className={cn(
        'theme-dark rounded-card bg-scrim border border-line-subtle p-3 font-mono text-xs text-ink-80 overflow-y-auto whitespace-pre-wrap',
        className,
      )}
    >
      {children}
    </pre>
  )
}
