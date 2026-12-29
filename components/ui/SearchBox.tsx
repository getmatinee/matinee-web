// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// The search input with its magnifier, for the top bar and the add-to-collection search

import type { InputHTMLAttributes, Ref } from 'react'
import { FiSearch, FiX } from 'react-icons/fi'
import { cn } from '@/lib/cn'

export function SearchBox({
  className = '',
  ref,
  clearLabel,
  onClear,
  ...props
}: Omit<InputHTMLAttributes<HTMLInputElement>, 'type'> & { ref?: Ref<HTMLInputElement>; clearLabel?: string; onClear?: () => void }) {
  return (
    <div
      className={cn(
        'flex items-center rounded-control border border-line-subtle bg-fill px-4 py-2 transition focus-within:border-primary-400',
        className,
      )}
    >
      <FiSearch className="mr-3 shrink-0 text-ink-50" aria-hidden />
      <input
        ref={ref}
        type="search"
        autoComplete="off"
        className="min-w-0 flex-1 bg-transparent text-sm text-white outline-none placeholder:text-ink-40 [&::-webkit-search-cancel-button]:hidden"
        {...props}
      />
      {onClear && props.value ? (
        <button type="button" aria-label={clearLabel} onMouseDown={(e) => e.preventDefault()} onClick={onClear} className="ml-3 text-ink-50 hover:text-white">
          <FiX />
        </button>
      ) : null}
    </div>
  )
}
