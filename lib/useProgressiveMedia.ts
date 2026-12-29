// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Loads a paginated media list into a sparse array so library grids paint after the first page

'use client'

import { startTransition, useCallback, useEffect, useRef, useState } from 'react'
import { api } from '@/lib/api'
import { lettersQuery, needsAllPagesForLetters, type ServerLetter } from '@/lib/letterIndex'
import { logNative } from '@/lib/native/debugLog'
import { withPlaybackSummaries } from '@/lib/playbackSummary'
import { EAGER_PAGES, pagesAround } from '@/lib/pageWindow'

const PAGE_SIZE = 500

interface Options {
  withPlaybackSummary?: boolean
  enabled?: boolean
  withLetters?: boolean
}

interface ProgressiveMedia<T> {
  items: (T | null)[]
  total: number
  loadedCount: number
  loading: boolean
  loadingMore: boolean
  error: boolean
  refreshItem: (id: string) => Promise<void>
  reload: () => void
  revalidate: () => void
  prioritize: (index: number) => void
  letters: ServerLetter[] | null
}

// Full-length sparse array with null placeholders for skeletons. Two pages load eagerly, the rest through `prioritize` or the letter fallback
export function useProgressiveMedia<T extends { id: string } = any>(
  endpoint: string,
  params: Record<string, string | number | undefined>,
  options: Options = {},
): ProgressiveMedia<T> {
  const { withPlaybackSummary = false, enabled = true, withLetters = false } = options
  const [items, setItems] = useState<(T | null)[]>([])
  const [letters, setLetters] = useState<ServerLetter[] | null>(null)
  const [total, setTotal] = useState<number | null>(null)
  const [loadedCount, setLoadedCount] = useState(0)
  const [loading, setLoading] = useState(true)
  const [loadingMore, setLoadingMore] = useState(false)
  const [error, setError] = useState(false)
  // Without it every key change renders one frame of the previous key's items and flashes the stale library
  const committedKeyRef = useRef<string | null>(null)

  const prioritizeRunnerRef = useRef<((index: number) => void) | null>(null)
  const revalidateRunnerRef = useRef<(() => Promise<void>) | null>(null)

  const paramsKey = `${endpoint}?${JSON.stringify(params)}&pb=${withPlaybackSummary}&lt=${withLetters}`
  const [reloadNonce, setReloadNonce] = useState(0)
  const reload = useCallback(() => setReloadNonce((n) => n + 1), [])
  const revalidate = useCallback(() => void revalidateRunnerRef.current?.(), [])

  useEffect(() => {
    if (!enabled) {
      setLoading(false)
      setLoadingMore(false)
      return
    }
    let cancelled = false
    const controller = new AbortController()
    setLoading(true)
    setLoadingMore(false)
    setError(false)
    setItems([])
    setTotal(null)
    setLoadedCount(0)
    setLetters(null)
    prioritizeRunnerRef.current = null
    revalidateRunnerRef.current = null

    const isCancel = (err: any) =>
      err?.code === 'ERR_CANCELED' || err?.name === 'CanceledError' || err?.name === 'AbortError'

    const withSummaries = async (batch: T[]): Promise<T[]> =>
      withPlaybackSummary ? withPlaybackSummaries(batch) : batch

    // Reports whether an index arrived, since an older server's 404 and an uncovered listing both leave the bar without one
    const loadLetters = async (): Promise<boolean> => {
      const query = withLetters ? lettersQuery(endpoint, params) : null
      if (!query) return false
      try {
        const { data } = await api.get('/media/letters', { params: query, signal: controller.signal })
        const index = Array.isArray(data?.letters) ? (data.letters as ServerLetter[]) : []
        if (index.length === 0) return false
        if (!cancelled) setLetters(index)
        return true
      } catch (err: any) {
        if (!cancelled && !isCancel(err)) logNative(`letters ${endpoint} failed ${err}`)
        return false
      }
    }

    const fetchPage = async (page: number): Promise<{ media: T[]; total: number }> => {
      const { data } = await api.get(endpoint, {
        params: { ...params, page, limit: PAGE_SIZE },
        signal: controller.signal,
      })
      return { media: (data.media || []) as T[], total: data.total ?? 0 }
    }

    const run = async () => {
      const hasIndex = loadLetters()
      try {
        const first = await fetchPage(1)
        if (cancelled) return
        const totalCount = Math.max(first.total, first.media.length)
        const slots: (T | null)[] = new Array(totalCount).fill(null)
        // The playback summaries merge in as a second pass so they never delay first paint
        for (let i = 0; i < first.media.length; i++) slots[i] = first.media[i]
        committedKeyRef.current = paramsKey
        setTotal(totalCount)
        setItems(slots.slice())
        setLoadedCount(first.media.length)
        setLoading(false)

        // Commits go through startTransition so the scroll-driven virtualizer range update preempts them
        const commitItems = () => startTransition(() => setItems(slots.slice()))

        const mergeSummaries = async (batch: T[], offset: number) => {
          const merged = await withSummaries(batch)
          if (cancelled || merged === batch) return
          let changed = false
          for (let i = 0; i < merged.length && offset + i < slots.length; i++) {
            if (merged[i] !== batch[i]) {
              slots[offset + i] = merged[i]
              changed = true
            }
          }
          if (changed) commitItems()
        }

        let totalPages = Math.max(1, Math.ceil(totalCount / PAGE_SIZE))
        const done = new Set<number>([1])
        // Errored pages stay out of `done` so prioritize can retry them, while the sequential fallback counts them or it would refetch forever
        const failed = new Set<number>()
        const inFlight = new Map<number, Promise<void>>()

        const loadPage = (page: number): Promise<void> => {
          if (page < 1 || page > totalPages || done.has(page)) return Promise.resolve()
          const existing = inFlight.get(page)
          if (existing) return existing
          setLoadingMore(true)
          const task = (async () => {
            const next = await fetchPage(page)
            if (cancelled) return
            const offset = (page - 1) * PAGE_SIZE
            for (let i = 0; i < next.media.length && offset + i < slots.length; i++) {
              slots[offset + i] = next.media[i]
            }
            done.add(page)
            commitItems()
            setLoadedCount((prev) => prev + next.media.length)
            await mergeSummaries(next.media, offset)
          })()
            .catch((err: any) => {
              if (cancelled || isCancel(err)) return
              failed.add(page)
              setError(true)
            })
            .finally(() => {
              inFlight.delete(page)
              if (!cancelled && inFlight.size === 0) setLoadingMore(false)
            })
          inFlight.set(page, task)
          return task
        }

        prioritizeRunnerRef.current = (index: number) => {
          for (const page of pagesAround(index, PAGE_SIZE, totalPages)) void loadPage(page)
        }

        let turn = 0
        // The pages on screen are swapped together once all of them arrived, and a failed request leaves them as they are
        revalidateRunnerRef.current = async () => {
          const ticket = ++turn
          await Promise.all(inFlight.values())
          try {
            const pages = await Promise.all([...done].map(async (page) => {
              const next = await fetchPage(page)
              return { page, total: next.total, media: await withSummaries(next.media) }
            }))
            if (cancelled || ticket !== turn) return
            slots.length = Math.max(pages[0].total, pages[0].media.length)
            slots.fill(null)
            for (const { page, media } of pages) {
              const offset = (page - 1) * PAGE_SIZE
              for (let i = 0; i < media.length && offset + i < slots.length; i++) slots[offset + i] = media[i]
            }
            totalPages = Math.max(1, Math.ceil(slots.length / PAGE_SIZE))
            startTransition(() => {
              setItems(slots.slice())
              setTotal(slots.length)
              setLoadedCount(pages.reduce((sum, { media }) => sum + media.length, 0))
            })
            void loadLetters()
          } catch {
          }
        }

        await mergeSummaries(first.media, 0)
        if (cancelled) return
        for (let page = 2; page <= Math.min(EAGER_PAGES, totalPages); page++) void loadPage(page)

        if (!needsAllPagesForLetters(withLetters, await hasIndex)) return
        let nextPage = 2
        while (!cancelled && done.size + failed.size < totalPages) {
          while (nextPage <= totalPages && (done.has(nextPage) || failed.has(nextPage))) nextPage++
          if (nextPage > totalPages) {
            const pending = Array.from(inFlight.values())
            if (pending.length === 0) break
            await Promise.all(pending)
            continue
          }
          await loadPage(nextPage)
        }
      } catch (err: any) {
        // Cancelled requests must not flip the grid into its error state, since the superseding run owns it
        if (isCancel(err)) return
        if (!cancelled) {
          // Committing the key is what lets the error show instead of skeletons forever
          committedKeyRef.current = paramsKey
          setError(true)
          setLoading(false)
          setLoadingMore(false)
        }
      }
    }

    run()
    return () => {
      cancelled = true
      prioritizeRunnerRef.current = null
      revalidateRunnerRef.current = null
      controller.abort()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- paramsKey encodes endpoint, params and options
  }, [paramsKey, enabled, reloadNonce])

  const prioritize = useCallback((index: number) => {
    if (index < 0) return
    prioritizeRunnerRef.current?.(index)
  }, [])

  const refreshItem = useCallback(async (id: string) => {
    // Grouped book-series rows carry a synthetic id with no detail endpoint, callers reload those
    if (id.startsWith('series:')) return
    try {
      const { data } = await api.get(endpoint === '/tv' ? `/tv/${id}` : `/media/${id}`)
      if (!data?.id) return
      setItems((prev) => prev.map((it) => (it && it.id === id ? { ...it, ...data } : it)))
    } catch {}
  }, [endpoint])

  if (committedKeyRef.current !== paramsKey) {
    return {
      items: [],
      total: 0,
      loadedCount: 0,
      loading: true,
      loadingMore: false,
      error: false,
      refreshItem,
      reload,
      revalidate,
      prioritize,
      letters: null,
    }
  }
  return {
    items,
    total: total ?? items.length,
    loadedCount,
    loading,
    loadingMore,
    error,
    refreshItem,
    reload,
    revalidate,
    prioritize,
    letters,
  }
}
