// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Admin review of titles without complete metadata, with the list at the left and the matches of the open title at the right
'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { FiCheckCircle, FiChevronLeft, FiChevronRight, FiRefreshCw } from 'react-icons/fi'
import { api } from '@/lib/api'
import { apiErrorStatus, getApiErrorMessage } from '@/lib/apiError'
import { cn } from '@/lib/cn'
import { useDateTimeFormat, useTranslation } from '@/lib/i18n'
import { searchArtist, searchTerms } from '@/lib/matchProviders'
import { isAudioType } from '@/lib/mediaTypes'
import { fileNameOf, firstFilled, folderOf, openAfter } from '@/lib/reviewQueue'
import { useToast } from '@/lib/useToast'
import { MatchSearch } from '@/components/admin/MatchSearch'
import MediaMetadataModal from '@/components/admin/MediaMetadataModal'
import MediaCover from '@/components/media/MediaCover'
import FileBrowser from '@/components/settings/FileBrowser'
import { Alert } from '@/components/ui/Alert'
import { Button, IconButton } from '@/components/ui/Button'
import { Dialog } from '@/components/ui/Dialog'
import { EmptyState } from '@/components/ui/EmptyState'
import { Select } from '@/components/ui/Input'
import { MoreMenu } from '@/components/ui/MoreMenu'
import { Tabs } from '@/components/ui/Tabs'
import { SubHeading } from '@/components/ui/Typography'

type ReviewStatus = 'unmatched' | 'partial' | 'pending'
type ReviewTab = ReviewStatus | 'conflicts'
type ReviewTypeFilter = '' | 'movie' | 'tv' | 'documentary' | 'music' | 'audiobook'

interface ReviewItem {
  id: string
  title: string
  media_type: string
  library_name: string | null
  metadata_status: ReviewStatus | 'matched'
  metadata_locked: boolean
  source_title?: string
  source_year?: number
  artist?: string
  conflict?: 'id' | 'year' | 'title'
  metadata_attempted_at: string | null
  poster_url: string | null
  has_poster: boolean
  has_overview: boolean
  file_path: string | null
  release_date: string | null
}

interface ReviewResponse {
  items: ReviewItem[] | null
  total: number
  counts?: Partial<Record<ReviewStatus, number>>
}

const PAGE_LIMIT = 50
const REVIEW_STATUSES: ReviewStatus[] = ['unmatched', 'partial', 'pending']
const NO_COUNTS: Record<ReviewStatus, number> = { unmatched: 0, partial: 0, pending: 0 }
const OVERVIEW_OPTIONAL_TYPES = ['music', 'audiobook', 'documentary', 'documentary_series']

const TAB_LABELS: Record<ReviewTab, string> = {
  unmatched: 'metadataReview.statusUnmatched',
  partial: 'metadataReview.statusPartial',
  pending: 'metadataReview.statusPending',
  conflicts: 'metadataReview.conflicts',
}

const CONFLICT_LABELS = {
  id: 'metadataReview.idConflict',
  year: 'metadataReview.yearConflict',
  title: 'metadataReview.titleConflict',
}

const isDocumentary = (item: ReviewItem) => item.media_type === 'documentary' || item.media_type === 'documentary_series'

export default function MetadataReviewModal({ open, onClose, previewLibraryId }: { open: boolean; onClose: () => void; previewLibraryId?: string }) {
  const { t } = useTranslation()
  const { formatDateTime } = useDateTimeFormat()
  const toast = useToast()
  const [tab, setTab] = useState<ReviewTab>('unmatched')
  const tabChosen = useRef(false)
  const requestNumber = useRef(0)
  const view = previewLibraryId ? 'sources' : tab === 'conflicts' ? 'conflicts' : undefined
  const [list, setList] = useState<{ items: ReviewItem[] | null; openId: string | null }>({ items: null, openId: null })
  const [total, setTotal] = useState(0)
  const [counts, setCounts] = useState(NO_COUNTS)
  const [typeFilter, setTypeFilter] = useState<ReviewTypeFilter>('')
  const [page, setPage] = useState(1)
  const [loadError, setLoadError] = useState('')
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)
  const [retryingAll, setRetryingAll] = useState(false)
  const [paneOpen, setPaneOpen] = useState(false)
  const [editing, setEditing] = useState<ReviewItem | null>(null)
  const [browsePath, setBrowsePath] = useState<string | null>(null)
  const totalPages = Math.max(1, Math.ceil(total / PAGE_LIMIT))
  const active = list.items?.find((item) => item.id === list.openId)
  const showPane = paneOpen && Boolean(active)

  const load = useCallback(async () => {
    const request = ++requestNumber.current
    setLoadError('')
    try {
      const { data } = await api.get<ReviewResponse>('/admin/metadata/review', {
        params: { view, library_id: previewLibraryId, status: view ? undefined : tab, type: typeFilter || undefined, page, limit: PAGE_LIMIT },
      })
      if (request !== requestNumber.current) return
      const nextCounts = { ...NO_COUNTS, ...data.counts }
      const pages = Math.max(1, Math.ceil((data.total || 0) / PAGE_LIMIT))
      if (!view) setCounts(nextCounts)
      const start = firstFilled(REVIEW_STATUSES, nextCounts)
      if (!view && !tabChosen.current && start !== tab && nextCounts[start] > 0) {
        setTab(start)
        return
      }
      tabChosen.current = true
      if (page > pages) {
        setPage(pages)
        return
      }
      const items = data.items ?? []
      setTotal(data.total || 0)
      setList((now) => ({ items, openId: openAfter(now.items ?? [], items, now.openId) }))
    } catch (err) {
      if (request !== requestNumber.current) return
      setList({ items: [], openId: null })
      setTotal(0)
      setLoadError(getApiErrorMessage(err, t('metadataReview.loadFailed')))
    }
  }, [tab, typeFilter, page, t, view, previewLibraryId])

  useEffect(() => {
    if (!open) return
    void load()
    return () => { requestNumber.current += 1 }
  }, [open, load])

  useEffect(() => {
    if (open) return
    tabChosen.current = false
    setTab('unmatched')
    setTypeFilter('')
    setPage(1)
    setErrors({})
    setPaneOpen(false)
    setList({ items: null, openId: null })
  }, [open])

  const startOver = () => {
    setPage(1)
    setPaneOpen(false)
    setList({ items: null, openId: null })
  }

  const chooseTab = (next: ReviewTab) => {
    if (next === tab) return
    tabChosen.current = true
    if (next === 'conflicts' && (typeFilter === 'music' || typeFilter === 'audiobook')) setTypeFilter('')
    setTab(next)
    startOver()
  }

  const turnPage = (next: number) => {
    startOver()
    setPage(next)
  }

  const clearError = (item: ReviewItem) => setErrors((now) => Object.fromEntries(Object.entries(now).filter(([id]) => id !== item.id)))

  // The preview lists every title of a library, so a matched one stays there and only the next one opens
  const matched = (item: ReviewItem) => {
    clearError(item)
    setList((now) => {
      const before = now.items ?? []
      const rest = before.filter((other) => other.id !== item.id)
      return { items: previewLibraryId ? before : rest, openId: openAfter(before, rest, item.id) }
    })
    void load()
  }

  const retry = async (item: ReviewItem) => {
    setBusy(true)
    clearError(item)
    try {
      const { data } = await api.post<{ item: ReviewItem; error?: string }>(`/admin/metadata/review/${item.id}/retry`)
      if (data.item && data.item.metadata_status !== 'matched') {
        setErrors((now) => ({ ...now, [item.id]: data.error || t('metadataReview.retryNoMatch') }))
      } else {
        toast.successMessage(`${item.title}: ${t('metadataReview.retryMatched')}`)
      }
      await load()
    } catch (err) {
      const message = apiErrorStatus(err) === 409 ? t('metadataReview.metadataLocked') : getApiErrorMessage(err, t('metadataReview.retryFailed'))
      setErrors((now) => ({ ...now, [item.id]: message }))
    } finally {
      setBusy(false)
    }
  }

  const reclassify = async (item: ReviewItem) => {
    setBusy(true)
    clearError(item)
    try {
      await api.post(`/admin/media/${item.id}/reclassify`, { kind: item.media_type === 'documentary_series' ? 'movie' : 'series' })
      toast.successMessage(`${item.title}: ${t('metadataReview.reclassified')}`)
      await load()
    } catch (err) {
      setErrors((now) => ({ ...now, [item.id]: getApiErrorMessage(err, t('metadataReview.reclassifyFailed')) }))
    } finally {
      setBusy(false)
    }
  }

  const retryAll = async () => {
    setRetryingAll(true)
    try {
      const { data } = await api.post<{ libraries_queued?: number }>('/admin/metadata/review/retry-all')
      toast.successMessage(t('metadataReview.retryAllQueued', { count: String(data.libraries_queued ?? 0) }))
    } catch (err) {
      toast.errorMessage(getApiErrorMessage(err, t('metadataReview.retryAllFailed')))
    } finally {
      setRetryingAll(false)
    }
  }

  const reason = (item: ReviewItem) => {
    if (previewLibraryId && item.source_title) {
      return t('metadataReview.searchFor', { title: item.source_title }) + (item.source_year ? ` (${item.source_year})` : '')
    }
    if (item.conflict) return t(CONFLICT_LABELS[item.conflict])
    const missing = [
      !item.has_poster && t('metadataReview.missingPoster'),
      !item.has_overview && !OVERVIEW_OPTIONAL_TYPES.includes(item.media_type) && t('metadataReview.missingOverview'),
    ].filter(Boolean)
    return missing.join(', ') || item.library_name || ''
  }

  const attempted = (item: ReviewItem) =>
    item.metadata_attempted_at
      ? `${t('metadataReview.lastAttempt')}: ${formatDateTime(item.metadata_attempted_at)}`
      : t('metadataReview.neverAttempted')

  const nothingLeft = !view && !typeFilter && REVIEW_STATUSES.every((status) => counts[status] === 0)
  const canRetryAll = !view && !typeFilter && !nothingLeft && list.items !== null

  return (
    <>
      <Dialog
        open={open}
        onClose={onClose}
        onBack={showPane ? () => setPaneOpen(false) : undefined}
        size="xl"
        flush
        backdropCloses={false}
        className="sm:h-[min(46rem,86vh)]"
        title={t(previewLibraryId ? 'metadataReview.preview' : 'metadataReview.title')}
        subtitle={view && t(view === 'sources' ? 'metadataReview.previewHint' : 'metadataReview.conflictsHint')}
        headerActions={canRetryAll && (
          <Button variant="ghost" size="sm" onClick={() => void retryAll()} loading={retryingAll}>
            <FiRefreshCw />
            {t('metadataReview.retryAll')}
          </Button>
        )}
      >
        <div className="flex h-full flex-col">
          {!previewLibraryId && (
            <div className={cn('flex flex-wrap items-center gap-x-4 border-b border-line px-4 sm:px-6', showPane && 'max-md:hidden')}>
              <Tabs
                rule={false}
                className="min-w-0 flex-1"
                items={[...REVIEW_STATUSES, 'conflicts' as const].map((id) => ({
                  id,
                  label: id === 'conflicts' ? t(TAB_LABELS[id]) : <>{t(TAB_LABELS[id])}<span className="tabular-nums opacity-60">{counts[id]}</span></>,
                }))}
                active={tab}
                onChange={(id) => chooseTab(id as ReviewTab)}
              />
              <Select
                fullWidth={false}
                value={typeFilter}
                onChange={(e) => {
                  setTypeFilter(e.target.value as ReviewTypeFilter)
                  startOver()
                }}
                aria-label={t('metadataReview.typeAll')}
                className="my-2 text-sm"
              >
                <option value="">{t('metadataReview.typeAll')}</option>
                <option value="movie">{t('mediaType.movies')}</option>
                <option value="tv">{t('mediaType.seriesPlural')}</option>
                <option value="documentary">{t('mediaType.documentaries')}</option>
                {tab !== 'conflicts' && <option value="music">{t('mediaType.music')}</option>}
                {tab !== 'conflicts' && <option value="audiobook">{t('mediaType.audiobooks')}</option>}
              </Select>
            </div>
          )}

          {loadError && <Alert tone="danger" className="m-4">{loadError}</Alert>}
          {list.items === null && <EmptyState>{t('common.loading')}</EmptyState>}
          {list.items?.length === 0 && !loadError && (
            <EmptyState className="my-auto" icon={<FiCheckCircle className="size-10" />}>
              {t(nothingLeft ? 'metadataReview.empty' : 'metadataReview.noCandidates')}
            </EmptyState>
          )}

          {list.items && list.items.length > 0 && (
            <div className="min-h-0 flex-1 md:grid md:grid-cols-[23rem_minmax(0,1fr)]">
              <div className={cn('flex h-full min-h-0 flex-col md:border-r md:border-line', showPane && 'max-md:hidden')}>
                <ul className="min-h-0 flex-1 overflow-y-auto p-2 sm:px-3">
                  {list.items.map((item) => {
                    const square = isAudioType(item.media_type)
                    return (
                      <li key={item.id}>
                        <button
                          type="button"
                          aria-current={item.id === active?.id || undefined}
                          onClick={() => {
                            setList((now) => ({ ...now, openId: item.id }))
                            setPaneOpen(true)
                          }}
                          className={cn('flex w-full items-center gap-4 rounded-control px-3 py-2 text-left', item.id === active?.id ? 'md:bg-fill-2' : 'hover:bg-fill')}
                        >
                          <MediaCover src={item.poster_url} alt="" aspect={square ? 'square' : 'poster'} width={32} height={square ? 32 : 48} className="shrink-0 rounded" />
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-sm font-medium" title={fileNameOf(item)}>{fileNameOf(item)}</span>
                            <span className="caption mt-0.5 block truncate">{reason(item)}</span>
                          </span>
                        </button>
                      </li>
                    )
                  })}
                </ul>
                {totalPages > 1 && (
                  <div className="flex items-center justify-between border-t border-line px-4 py-2">
                    <IconButton size="sm" onClick={() => turnPage(page - 1)} disabled={page <= 1} aria-label={t('metadataReview.prevPage')}>
                      <FiChevronLeft />
                    </IconButton>
                    <span className="caption tabular-nums">{t('metadataReview.pageOf', { page: String(page), pages: String(totalPages) })}</span>
                    <IconButton size="sm" onClick={() => turnPage(page + 1)} disabled={page >= totalPages} aria-label={t('metadataReview.nextPage')}>
                      <FiChevronRight />
                    </IconButton>
                  </div>
                )}
              </div>

              {active && (
                <section key={active.id} className={cn('h-full space-y-4 overflow-y-auto px-4 py-4 sm:px-6', !showPane && 'max-md:hidden')}>
                  <div className="flex items-start gap-3">
                    <IconButton size="sm" className="-ml-1.5 md:hidden" aria-label={t('common.back')} onClick={() => setPaneOpen(false)}>
                      <FiChevronLeft />
                    </IconButton>
                    <div className="min-w-0 flex-1">
                      <SubHeading className="break-words">{fileNameOf(active)}</SubHeading>
                      {folderOf(active) && <p className="caption mt-0.5 break-words">{folderOf(active)}</p>}
                      <p className="caption mt-0.5">
                        {[active.library_name, attempted(active)].filter(Boolean).join(', ')}
                      </p>
                    </div>
                    <MoreMenu
                      iconTrigger
                      actions={[
                        { label: t('metadataEditor.title'), onSelect: () => setEditing(active) },
                        ...(active.file_path ? [{ label: t('fileBrowser.openFolder'), onSelect: () => setBrowsePath(active.file_path) }] : []),
                        ...(view || busy ? [] : [{ label: t('metadataReview.retry'), onSelect: () => void retry(active) }]),
                        ...(previewLibraryId || busy || !isDocumentary(active) ? [] : [{
                          label: t(active.media_type === 'documentary_series' ? 'metadataReview.treatAsMovie' : 'metadataReview.treatAsSeries'),
                          onSelect: () => void reclassify(active),
                        }]),
                      ]}
                    />
                  </div>
                  {errors[active.id] && <Alert tone="danger">{errors[active.id]}</Alert>}
                  <MatchSearch
                    target={{
                      mediaId: active.id,
                      mediaType: active.media_type,
                      ...(active.source_title ? { title: active.source_title, year: String(active.source_year ?? '') } : searchTerms(active.title, active.release_date)),
                      artist: searchArtist(active.artist),
                      locked: active.metadata_locked,
                    }}
                    onApplied={() => matched(active)}
                  />
                </section>
              )}
            </div>
          )}
        </div>
      </Dialog>

      {editing && (
        <MediaMetadataModal
          open
          onClose={() => setEditing(null)}
          mediaId={editing.id}
          mediaType={editing.media_type}
          sourceTitle={editing.source_title}
          sourceYear={editing.source_year}
          onUpdated={() => void load()}
        />
      )}
      {browsePath !== null && <FileBrowser open locate={browsePath} onClose={() => setBrowsePath(null)} />}
    </>
  )
}
