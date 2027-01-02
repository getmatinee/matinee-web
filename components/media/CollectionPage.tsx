// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Shared skeleton of the playlists and watchlist pages, from the query-param detail route to the kept overview scroll position

'use client'

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from 'react'
import { usePathname, useSearchParams } from 'next/navigation'
import { FiPlus, FiTrash2 } from 'react-icons/fi'
import { ListPageHeader } from '@/components/media/ListPageHeader'
import { DetailFacts } from '@/components/media/DetailFacts'
import { RetryAlert } from '@/components/ui/Alert'
import { Button } from '@/components/ui/Button'
import { Dialog } from '@/components/ui/Dialog'
import { EmptyState } from '@/components/ui/EmptyState'
import { Input } from '@/components/ui/Input'
import { Spinner } from '@/components/ui/Spinner'
import { HeroTitle } from '@/components/ui/Typography'
import { useConfirm } from '@/contexts/ConfirmContext'
import { api } from '@/lib/api'
import { useTranslation } from '@/lib/i18n'
import { pinnedFirst, type LibrarySortValue } from '@/lib/librarySort'
import { useMinBusy } from '@/lib/useMinBusy'
import { usePageTitle } from '@/lib/usePageTitle'
import { useToast } from '@/lib/useToast'
import { findScrollParent } from '@/lib/scroll'

export interface CollectionRoute {
  selectedId: string | null
  open: (id: string) => void
  close: () => void
  leaveMissing: () => void
}

export function useCollectionRoute(): CollectionRoute {
  const pathname = usePathname()
  const selectedId = useSearchParams().get('id')
  const open = useCallback(
    (id: string) => window.history.pushState(null, '', `${pathname}?id=${encodeURIComponent(id)}`),
    [pathname],
  )
  const close = useCallback(() => window.history.pushState(null, '', pathname), [pathname])
  // Takes the entry out of the history, or Back would lead to it again
  const leaveMissing = useCallback(() => window.history.replaceState(null, '', pathname), [pathname])
  // The same id arriving again is a re-render, and zeroing the scroller for it would throw a reader out mid-scroll
  const scrolledForRef = useRef<string | null>(null)
  useEffect(() => {
    if (!selectedId || scrolledForRef.current === selectedId) return
    scrolledForRef.current = selectedId
    const scroller = document.querySelector('main')
    if (scroller) scroller.scrollTop = 0
    window.scrollTo(0, 0)
  }, [selectedId])
  return useMemo(() => ({ selectedId, open, close, leaveMissing }), [selectedId, open, close, leaveMissing])
}

interface CollectionEntry {
  id: string
  name: string
  description?: string | null
  is_public?: boolean
  created_at?: string
}

interface CollectionListingOptions<T extends CollectionEntry> {
  endpoint: '/playlists' | '/lists'
  listKey: 'playlists' | 'lists'
  loadErrorMessage: string
  missingMessage: string
  saveErrorMessage: string
  mapEntries?: (entries: T[]) => T[]
  isPinned: (entry: T) => boolean
  keepDeepLink?: (id: string) => boolean
  sort: LibrarySortValue | null
  route: CollectionRoute
}

export function useCollectionListing<T extends CollectionEntry>({
  endpoint,
  listKey,
  loadErrorMessage,
  missingMessage,
  saveErrorMessage,
  mapEntries,
  isPinned,
  keepDeepLink,
  sort,
  route,
}: CollectionListingOptions<T>) {
  const { t } = useTranslation()
  const toast = useToast()
  const [entries, setEntries] = useState<T[]>([])
  const [loading, setLoading] = useState(true)
  const [failed, setFailed] = useState(false)
  const loadedRef = useRef(false)
  const [shareOpen, setShareOpen] = useState(false)
  const publicBusy = useMinBusy()
  const dirtyRef = useRef(false)
  const load = useCallback(
    async (silent = false) => {
      if (!silent) setLoading(true)
      try {
        const { data } = await api.get(endpoint)
        const fetched = (data[listKey] || []) as T[]
        setEntries(mapEntries ? mapEntries(fetched) : fetched)
        loadedRef.current = true
        setFailed(false)
      } catch {
        if (loadedRef.current) toast.errorMessage(loadErrorMessage)
        else setFailed(true)
      } finally {
        if (!silent) setLoading(false)
      }
    },
    [endpoint, listKey, loadErrorMessage, mapEntries, toast],
  )

  useEffect(() => {
    void load()
  }, [load])

  useEffect(() => {
    if (route.selectedId || !dirtyRef.current) return
    dirtyRef.current = false
    void load(true)
  }, [route.selectedId, load])

  const selected = route.selectedId ? (entries.find((entry) => entry.id === route.selectedId) ?? null) : null

  const sortedEntries = useMemo(
    () => pinnedFirst(entries, isPinned, sort ?? 'title_asc'),
    [entries, isPinned, sort],
  )

  useEffect(() => {
    if (loading || failed || !route.selectedId) return
    if (keepDeepLink?.(route.selectedId)) return
    if (entries.some((entry) => entry.id === route.selectedId)) return
    route.leaveMissing()
    toast.errorMessage(missingMessage)
  }, [loading, failed, entries, route, keepDeepLink, missingMessage, toast])

  const createEntry = useCallback(
    async (name: string) => {
      try {
        await api.post(endpoint, { name })
        await load()
        return true
      } catch {
        toast.errorMessage(saveErrorMessage)
        return false
      }
    },
    [endpoint, load, saveErrorMessage, toast],
  )

  const renameEntry = useCallback(
    async (entry: T, name: string) => {
      try {
        await api.put(`${endpoint}/${entry.id}`, { name, description: entry.description || '' })
        setEntries((prev) => prev.map((e) => (e.id === entry.id ? { ...e, name } : e)))
      } catch {
        toast.errorMessage(saveErrorMessage)
      }
    },
    [endpoint, saveErrorMessage, toast],
  )

  const deleteEntry = useCallback(
    async (entry: T) => {
      try {
        await api.delete(`${endpoint}/${entry.id}`)
        route.leaveMissing()
        await load()
      } catch {
        toast.errorMessage(saveErrorMessage)
      }
    },
    [endpoint, load, route, saveErrorMessage, toast],
  )

  const togglePublic = useCallback(
    (entry: T) => {
      void publicBusy.run(async () => {
        try {
          await api.put(`${endpoint}/${entry.id}`, {
            name: entry.name,
            description: entry.description || '',
            is_public: !entry.is_public,
          })
          setEntries((prev) =>
            prev.map((e) => (e.id === entry.id ? { ...e, is_public: !entry.is_public } : e)),
          )
        } catch {
          toast.errorMessage(saveErrorMessage)
        }
      })
    },
    [endpoint, publicBusy, saveErrorMessage, toast],
  )

  return {
    entries,
    setEntries,
    loading,
    loadError: failed && !loading ? (
      <RetryAlert retryLabel={t('common.retry')} onRetry={() => void load()}>{loadErrorMessage}</RetryAlert>
    ) : null,
    dirtyRef,
    selected,
    sortedEntries,
    createEntry,
    renameEntry,
    deleteEntry,
    togglePublic,
    shareOpen,
    setShareOpen,
  }
}

const SCROLL_PREFIX = 'collectionScroll:'

function useOverviewScrollRestore(key: string, ready: boolean, rootRef: RefObject<HTMLElement | null>) {
  useEffect(() => {
    if (!ready) return
    const root = rootRef.current
    if (!root || typeof window === 'undefined') return
    const scroller = findScrollParent(root)
    if (!scroller) return
    let stored = 0
    try {
      stored = Number(sessionStorage.getItem(SCROLL_PREFIX + key)) || 0
    } catch {}
    let restored = false
    let raf: number | null = null
    const save = () => {
      raf = null
      if (!restored) return
      try {
        sessionStorage.setItem(SCROLL_PREFIX + key, String(scroller.scrollTop))
      } catch {}
    }
    const onScroll = () => {
      if (raf == null) raf = window.requestAnimationFrame(save)
    }
    scroller.addEventListener('scroll', onScroll, { passive: true })
    let tries = 0
    const attempt = () => {
      if (stored <= 0) {
        scroller.scrollTop = 0
        restored = true
        return
      }
      if (scroller.scrollHeight - scroller.clientHeight >= stored) {
        scroller.scrollTop = stored
        restored = true
        return
      }
      if (++tries < 60) window.requestAnimationFrame(attempt)
      else restored = true
    }
    window.requestAnimationFrame(attempt)
    return () => {
      scroller.removeEventListener('scroll', onScroll)
      if (raf != null) window.cancelAnimationFrame(raf)
    }
  }, [key, ready, rootRef])
}

interface CollectionOverviewProps {
  title: string
  countLabel?: string
  loading: boolean
  loadError: ReactNode
  isEmpty: boolean
  emptyIcon: ReactNode
  emptyLabel: string
  createLabel: string
  createActionLabel: string
  createPlaceholder: string
  onCreate: (name: string) => Promise<boolean>
  sortControl?: ReactNode
  scrollKey: string
  children: ReactNode
}

export function CollectionOverview({
  title,
  countLabel,
  loading,
  loadError,
  isEmpty,
  emptyIcon,
  emptyLabel,
  createLabel,
  createActionLabel,
  createPlaceholder,
  onCreate,
  sortControl,
  scrollKey,
  children,
}: CollectionOverviewProps) {
  const { t } = useTranslation()
  usePageTitle(title)
  const [createOpen, setCreateOpen] = useState(false)
  const [newName, setNewName] = useState('')
  const createBusy = useMinBusy()
  const rootRef = useRef<HTMLDivElement | null>(null)
  useOverviewScrollRestore(scrollKey, !loading, rootRef)

  const create = () => {
    const name = newName.trim()
    if (!name) return
    void createBusy.run(async () => {
      if (await onCreate(name)) {
        setNewName('')
        setCreateOpen(false)
      }
    })
  }

  return (
    <div ref={rootRef} className="space-y-8 pb-24">
      <ListPageHeader
        title={title}
        count={countLabel}
        controls={
          <>
            {sortControl}
            <Button variant="primary" size="md" onClick={() => setCreateOpen(true)}>
              <FiPlus /> {createLabel}
            </Button>
          </>
        }
      />

      {loading ? (
        <EmptyState icon={<Spinner size="md" />}>{t('common.loading')}</EmptyState>
      ) : loadError ? (
        loadError
      ) : isEmpty ? (
        <EmptyState icon={emptyIcon}>{emptyLabel}</EmptyState>
      ) : (
        <div className="poster-grid">{children}</div>
      )}

      <Dialog
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title={createLabel}
        size="sm"
        compact
        footer={
          <>
            <Button variant="ghost" onClick={() => setCreateOpen(false)}>
              {t('common.cancel')}
            </Button>
            <Button variant="primary" onClick={create} loading={createBusy.busy} disabled={!newName.trim()}>
              {createActionLabel}
            </Button>
          </>
        }
      >
        <Input
          value={newName}
          onChange={(e) => setNewName(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && create()}
          placeholder={createPlaceholder}
          autoFocus
        />
      </Dialog>
    </div>
  )
}

interface CollectionEditBarProps {
  name: string
  placeholder: string
  deleteLabel: string
  deleteQuestion: string
  onRename: (name: string) => Promise<void>
  onDelete: () => Promise<void>
  extra?: ReactNode
}

export function CollectionHeader({
  cover,
  title,
  description,
  facts,
  actions,
}: {
  cover: ReactNode
  title: string
  description?: string | null
  facts?: ReactNode
  actions?: ReactNode
}) {
  usePageTitle(title)
  return (
    <header className="flex flex-col gap-6 sm:flex-row sm:items-end sm:gap-10">
      {cover}
      <div className="min-w-0 flex-1 space-y-4">
        <div>
          <HeroTitle size="md" className="break-words">{title}</HeroTitle>
          {description && <p className="mt-2 text-lg text-ink-70">{description}</p>}
        </div>
        {facts && <DetailFacts>{facts}</DetailFacts>}
        {actions && <div className="flex flex-wrap items-center gap-2 pt-1">{actions}</div>}
      </div>
    </header>
  )
}

export function CollectionEditBar({
  name,
  placeholder,
  deleteLabel,
  deleteQuestion,
  onRename,
  onDelete,
  extra,
}: CollectionEditBarProps) {
  const { t } = useTranslation()
  const confirm = useConfirm()
  const [value, setValue] = useState(name)
  const renameBusy = useMinBusy()
  const deleteBusy = useMinBusy()

  const rename = () => {
    const next = value.trim()
    if (!next || next === name) return
    void renameBusy.run(() => onRename(next))
  }

  const remove = async () => {
    if (!(await confirm({ title: deleteQuestion, confirmLabel: t('common.delete'), tone: 'danger' }))) return
    void deleteBusy.run(onDelete)
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      <Input
        value={value}
        onChange={(e) => setValue(e.target.value)}
        onKeyDown={(e) => e.key === 'Enter' && rename()}
        placeholder={placeholder}
        fullWidth={false}
        className="flex-1 min-w-[200px] sm:max-w-sm"
      />
      <Button
        variant="secondary"
        size="md"
        onClick={rename}
        loading={renameBusy.busy}
        disabled={!value.trim() || value.trim() === name}
      >
        {t('common.save')}
      </Button>
      {extra}
      <Button variant="danger" size="md" onClick={remove} loading={deleteBusy.busy} className="ml-auto">
        <FiTrash2 /> {deleteLabel}
      </Button>
    </div>
  )
}
