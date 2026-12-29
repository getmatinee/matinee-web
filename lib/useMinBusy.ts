// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Busy-state hooks that keep a loading indicator up for a minimum time, so even instant actions give readable feedback

'use client'

import { useCallback, useEffect, useRef, useState } from 'react'

const MIN_BUSY_MS = 1000

export function useMinBusy(minMs: number = MIN_BUSY_MS) {
  const [count, setCount] = useState(0)
  const mountedRef = useRef(true)

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
    }
  }, [])

  const run = useCallback(
    async <T,>(action: () => Promise<T>): Promise<T> => {
      const started = Date.now()
      setCount((c) => c + 1)
      try {
        return await action()
      } finally {
        const release = () => {
          if (mountedRef.current) setCount((c) => c - 1)
        }
        const remaining = minMs - (Date.now() - started)
        if (remaining > 0) setTimeout(release, remaining)
        else release()
      }
    },
    [minMs],
  )

  return { busy: count > 0, run }
}

export function useMinBusySet(minMs: number = MIN_BUSY_MS) {
  const [counts, setCounts] = useState<Record<string, number>>({})
  const mountedRef = useRef(true)

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
    }
  }, [])

  const run = useCallback(
    async <T,>(key: string, action: () => Promise<T>): Promise<T> => {
      const started = Date.now()
      setCounts((c) => ({ ...c, [key]: (c[key] || 0) + 1 }))
      try {
        return await action()
      } finally {
        const release = () => {
          if (!mountedRef.current) return
          setCounts((c) => {
            const next = { ...c }
            const value = (next[key] || 0) - 1
            if (value <= 0) delete next[key]
            else next[key] = value
            return next
          })
        }
        const remaining = minMs - (Date.now() - started)
        if (remaining > 0) setTimeout(release, remaining)
        else release()
      }
    },
    [minMs],
  )

  const isBusy = useCallback((key: string) => (counts[key] || 0) > 0, [counts])

  return { isBusy, run }
}
