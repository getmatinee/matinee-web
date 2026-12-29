// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Search-as-you-type with a debounce, where only the answer to the newest term may land

'use client'

import { useEffect, useRef, useState } from 'react'
import { createRequestSequence } from '@/lib/requestSequence'

export interface SearchState<T> {
  results: T
  loading: boolean
  failed: boolean
  searched: boolean
}

interface SearchOptions<T> {
  search: (term: string) => Promise<T>
  empty: T
  minChars: number
  debounceMs: number
}

function sameState<T>(a: SearchState<T>, b: SearchState<T>): boolean {
  return a.results === b.results && a.loading === b.loading && a.failed === b.failed && a.searched === b.searched
}

export function createDebouncedSearch<T>({
  search,
  empty,
  minChars,
  debounceMs,
  onChange,
}: SearchOptions<T> & { onChange: (state: SearchState<T>) => void }) {
  const sequence = createRequestSequence()
  let state: SearchState<T> = { results: empty, loading: false, failed: false, searched: false }
  let timer: ReturnType<typeof setTimeout> | null = null
  let term = ''

  const emit = (patch: Partial<SearchState<T>>) => {
    const next = { ...state, ...patch }
    if (sameState(state, next)) return
    state = next
    onChange(state)
  }

  // Every new term takes a ticket, so an answer still in flight for an older term is dropped
  const cancel = () => {
    if (timer) clearTimeout(timer)
    timer = null
    sequence.next()
  }

  const run = async () => {
    timer = null
    const ticket = sequence.next()
    emit({ loading: true, failed: false })
    try {
      const results = await search(term)
      if (sequence.isCurrent(ticket)) emit({ results, loading: false, searched: true })
    } catch {
      if (sequence.isCurrent(ticket)) emit({ results: empty, loading: false, failed: true, searched: true })
    }
  }

  return {
    update: (query: string) => {
      cancel()
      term = query.trim()
      if (term.length < minChars) {
        emit({ results: empty, loading: false, failed: false, searched: false })
        return
      }
      timer = setTimeout(() => void run(), debounceMs)
    },
    retry: () => {
      if (term.length < minChars) return
      cancel()
      void run()
    },
    cancel,
  }
}

export function useDebouncedSearch<T>(query: string, options: SearchOptions<T>) {
  const searchRef = useRef(options.search)
  useEffect(() => {
    searchRef.current = options.search
  })
  const [state, setState] = useState<SearchState<T>>(() => ({
    results: options.empty,
    loading: false,
    failed: false,
    searched: false,
  }))
  const [core] = useState(() =>
    createDebouncedSearch<T>({ ...options, search: (term) => searchRef.current(term), onChange: setState }),
  )

  useEffect(() => {
    core.update(query)
    return core.cancel
  }, [core, query])

  return { ...state, retry: core.retry }
}
