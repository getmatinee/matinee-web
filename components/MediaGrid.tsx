// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Virtualized poster grid of the library and list pages, with skeletons for unloaded slots and index scrolling for the jump bar
'use client'

import Link from 'next/link'
import PosterFrame from '@/components/media/PosterFrame'
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type RefObject,
  type ReactNode,
} from 'react'
import { useTranslation } from '@/lib/i18n'
import { releaseYear } from '@/lib/format'
import { progressPercent } from '@/lib/progressPercent'
import { useAuth } from '@/contexts/AuthContext'
import { canManageContent } from '@/lib/contentAccess'
import { bookSeriesPath, mediaDetailPath } from '@/lib/mediaRoutes'
import { getSortLetter } from '@/lib/sortLetter'
import { findScrollParent } from '@/lib/scroll'
import { phoneViewportQuery } from '@/lib/viewport'
import { POSTER_ASPECT_RATIO, POSTER_CARD_GAP, POSTER_CARD_WIDTH } from '@/lib/posterLayout'
import { readRememberedGrid, rememberGrid, reservedGridHeight, type RememberedGrid } from '@/lib/gridReserve'
import MediaMetadataModal from '@/components/admin/MediaMetadataModal'
import BookSeriesEditModal from '@/components/admin/BookSeriesEditModal'
import { EmptyState } from '@/components/ui/EmptyState'
import { RetryAlert } from '@/components/ui/Alert'
import { countText } from '@/lib/countText'

export interface PlaybackStateInfo {
  watched: boolean
  current_time_seconds?: number
  duration_seconds?: number
  progress_percent?: number
}

interface Media {
  id: string
  title: string
  poster_url?: string
  backdrop_url?: string
  release_date?: string
  rating_average?: number
  media_type: string
  square_poster?: boolean
  updated_at?: string
  playback_state?: PlaybackStateInfo
  book_count?: number
  book_number?: number
  library_id?: string
}

// Lets the jump bar reach an item the virtualized grid has not rendered
export interface MediaGridScrollApi {
  scrollToIndex: (index: number) => void
  getScrollMetrics: () => { columns: number; rowHeight: number; containerTop: number } | null
}

interface MediaGridProps {
  media: (Media | null)[]
  aspectRatio?: 'poster' | 'square'
  onMetadataUpdated?: (id?: string) => void
  trailingSkeletons?: number
  scrollApiRef?: RefObject<MediaGridScrollApi | null>
  error?: boolean
  onRetry?: () => void
  onVisibleEnd?: (index: number) => void
}

// Mirrors the ".poster-grid" CSS so the virtualized grid looks identical to it
const MIN_COL_WIDTH = 145
const GRID_GAP = POSTER_CARD_GAP
const MOBILE_GRID_GAP = 14
const TEXT_BLOCK_HEIGHT = 68
const OVERSCAN_ROWS = 3
const PREMEASURE_CELLS = 24
const JUMP_SCROLL_MARGIN = 16

interface GridLayout {
  columns: number
  colWidth: number
  gap: number
  cardHeight: number
  rowHeight: number
}

function computeLayout(
  width: number,
  isMobile: boolean,
  aspectRatio: 'poster' | 'square',
  textBlockHeight: number,
): GridLayout {
  let columns: number
  let gap: number
  let colWidth: number
  if (isMobile) {
    gap = MOBILE_GRID_GAP
    columns = 2
    colWidth = Math.max(1, (width - gap) / 2)
  } else {
    gap = GRID_GAP
    columns = Math.max(1, Math.floor((width + gap) / (MIN_COL_WIDTH + gap)))
    colWidth = (width - (columns - 1) * gap) / columns
  }
  const posterHeight = aspectRatio === 'square' ? colWidth : colWidth * POSTER_ASPECT_RATIO
  const cardHeight = Math.round(posterHeight) + textBlockHeight
  return { columns, colWidth, gap, cardHeight, rowHeight: cardHeight + gap }
}

function layoutsEqual(a: GridLayout, b: GridLayout): boolean {
  return (
    a.columns === b.columns &&
    a.colWidth === b.colWidth &&
    a.gap === b.gap &&
    a.cardHeight === b.cardHeight
  )
}

function CardFacts({ item }: { item: any }) {
  const { t } = useTranslation()
  const facts = [
    item.media_type === 'audiobook' && (item.book_number ?? 0) > 0 ? `#${item.book_number}` : null,
    item.media_type === 'book_series' && (item.book_count ?? 0) > 0
      ? countText(t, 'books', item.book_count)
      : null,
    item.release_date ? releaseYear(item.release_date) : null,
  ].filter(Boolean)
  if (facts.length === 0 && !item.rating_average) return null
  return (
    <p className="hint flex flex-wrap gap-x-2 tabular-nums">
      {facts.map((fact) => (
        <span key={String(fact)}>{fact}</span>
      ))}
      {item.rating_average ? <span className="text-primary-300">{item.rating_average.toFixed(1)}</span> : null}
    </p>
  )
}

export default function MediaGrid({
  media,
  aspectRatio = 'poster',
  onMetadataUpdated,
  trailingSkeletons = 0,
  scrollApiRef,
  error = false,
  onRetry,
  onVisibleEnd,
}: MediaGridProps) {
  const { t } = useTranslation()
  const { user, account } = useAuth()
  const [editItem, setEditItem] = useState<Media | null>(null)
  const [containerEl, setContainerEl] = useState<HTMLDivElement | null>(null)
  const containerRef = useRef<HTMLDivElement | null>(null)
  const attachContainer = useCallback((el: HTMLDivElement | null) => {
    containerRef.current = el
    setContainerEl(el)
  }, [])
  const textProbeRef = useRef<HTMLDivElement>(null)
  const scrollerRef = useRef<HTMLElement | null>(null)
  const rafRef = useRef<number | null>(null)
  const [layout, setLayout] = useState<GridLayout | null>(null)
  const [range, setRange] = useState({ start: 0, end: OVERSCAN_ROWS + 5 })
  // Read in a layout effect rather than during render, since the server-rendered markup has no reserve
  const [remembered, setRemembered] = useState<RememberedGrid | null>(null)
  useLayoutEffect(() => {
    setRemembered(readRememberedGrid(aspectRatio))
  }, [aspectRatio])
  useEffect(() => {
    if (layout) rememberGrid(aspectRatio, { columns: layout.columns, rowHeight: layout.rowHeight, gap: layout.gap })
  }, [layout, aspectRatio])

  const layoutRef = useRef<GridLayout | null>(null)
  layoutRef.current = layout
  const onVisibleEndRef = useRef(onVisibleEnd)
  onVisibleEndRef.current = onVisibleEnd
  const jumpTargetRef = useRef<{ row: number; until: number } | null>(null)

  const skeletonCount = Math.max(0, trailingSkeletons)
  const totalCount = media.length + skeletonCount

  const updateRange = useCallback(() => {
    const el = containerRef.current
    const l = layoutRef.current
    if (!el || !l) return
    const scroller = scrollerRef.current
    const rect = el.getBoundingClientRect()
    const scrollerTop = scroller ? scroller.getBoundingClientRect().top : 0
    const viewportHeight = scroller ? scroller.clientHeight : window.innerHeight
    const visibleStart = scrollerTop - rect.top
    let start = Math.max(0, Math.floor(visibleStart / l.rowHeight) - OVERSCAN_ROWS)
    let end = Math.max(start + 1, Math.ceil((visibleStart + viewportHeight) / l.rowHeight) + OVERSCAN_ROWS)
    const jump = jumpTargetRef.current
    if (jump) {
      if (Date.now() > jump.until || (jump.row >= start && jump.row < end)) {
        jumpTargetRef.current = null
      } else {
        start = Math.min(start, Math.max(0, jump.row - OVERSCAN_ROWS))
        end = Math.max(end, jump.row + OVERSCAN_ROWS + 5)
      }
    }
    setRange((prev) => (prev.start === start && prev.end === end ? prev : { start, end }))
    onVisibleEndRef.current?.(end * l.columns - 1)
  }, [])

  useLayoutEffect(() => {
    const el = containerEl
    if (!el || typeof window === 'undefined') return
    scrollerRef.current = findScrollParent(el)

    const mql = phoneViewportQuery()
    let remeasureRaf: number | null = null
    const measure = () => {
      const width = el.clientWidth
      if (width <= 0) {
        if (remeasureRaf == null) {
          remeasureRaf = window.requestAnimationFrame(() => {
            remeasureRaf = null
            measure()
          })
        }
        return
      }
      const probed = textProbeRef.current?.offsetHeight ?? 0
      const textHeight = probed > 0 ? probed : TEXT_BLOCK_HEIGHT
      const next = computeLayout(width, mql.matches, aspectRatio, textHeight)
      setLayout((prev) => (prev && layoutsEqual(prev, next) ? prev : next))
    }
    measure()

    const scheduleUpdate = () => {
      if (rafRef.current != null) return
      rafRef.current = window.requestAnimationFrame(() => {
        rafRef.current = null
        updateRange()
      })
    }

    const scrollTarget: HTMLElement | Window = scrollerRef.current ?? window
    scrollTarget.addEventListener('scroll', scheduleUpdate, { passive: true })
    window.addEventListener('resize', scheduleUpdate)
    mql.addEventListener('change', measure)
    const observer = new ResizeObserver(() => {
      measure()
      scheduleUpdate()
    })
    observer.observe(el)

    return () => {
      scrollTarget.removeEventListener('scroll', scheduleUpdate)
      window.removeEventListener('resize', scheduleUpdate)
      mql.removeEventListener('change', measure)
      observer.disconnect()
      if (remeasureRaf != null) {
        window.cancelAnimationFrame(remeasureRaf)
      }
      if (rafRef.current != null) {
        window.cancelAnimationFrame(rafRef.current)
        rafRef.current = null
      }
    }
  }, [containerEl, aspectRatio, updateRange])

  useEffect(() => {
    updateRange()
  }, [layout, totalCount, updateRange])

  useEffect(() => {
    if (!scrollApiRef) return
    scrollApiRef.current = {
      scrollToIndex: (index: number) => {
        const el = containerRef.current
        const l = layoutRef.current
        if (!el || !l) return
        const row = Math.floor(Math.max(0, index) / l.columns)
        jumpTargetRef.current = { row, until: Date.now() + 1500 }
        updateRange()
        const rect = el.getBoundingClientRect()
        const scroller = scrollerRef.current
        if (scroller) {
          const scrollerRect = scroller.getBoundingClientRect()
          const top = scroller.scrollTop + (rect.top - scrollerRect.top) + row * l.rowHeight - JUMP_SCROLL_MARGIN
          scroller.scrollTo({ top: Math.max(0, top), behavior: 'smooth' })
        } else {
          const top = window.scrollY + rect.top + row * l.rowHeight - JUMP_SCROLL_MARGIN
          window.scrollTo({ top: Math.max(0, top), behavior: 'smooth' })
        }
      },
      getScrollMetrics: () => {
        const el = containerRef.current
        const l = layoutRef.current
        if (!el || !l) return null
        const rect = el.getBoundingClientRect()
        const scroller = scrollerRef.current
        const scrollerTop = scroller ? scroller.getBoundingClientRect().top : 0
        const scrollTop = scroller ? scroller.scrollTop : window.scrollY
        return { columns: l.columns, rowHeight: l.rowHeight, containerTop: scrollTop + (rect.top - scrollerTop) }
      },
    }
    return () => {
      if (scrollApiRef) scrollApiRef.current = null
    }
  }, [scrollApiRef, updateRange])

  const aspectClass = aspectRatio === 'square' ? 'aspect-square' : 'aspect-[2/3]'
  const showEdit = canManageContent(user, account)

  const errorAlert = error ? (
    <RetryAlert retryLabel={t('common.retry')} onRetry={onRetry}>
      {t('grid.loadFailed')}
    </RetryAlert>
  ) : null

  if (totalCount === 0) {
    return errorAlert ?? <EmptyState>{t('grid.noMedia')}</EmptyState>
  }

  const renderCard = (item: Media, eager: boolean) => {
    const progress = progressPercent(item.playback_state)
    const watched = item.playback_state?.watched

    const href =
      item.media_type === 'book_series'
        ? bookSeriesPath(item.title, item.library_id)
        : mediaDetailPath(item.media_type, item.id)

    return (
      <Link
        href={href}
        className="group relative block scroll-mt-24 w-full"
        data-sort-letter={getSortLetter(item.title)}
      >
        <PosterFrame
          src={item.poster_url}
          alt={item.title}
          aspect={item.square_poster ? 'square' : aspectRatio}
          updatedAt={item.updated_at}
          sizes={`${POSTER_CARD_WIDTH}px`}
          eager={eager}
          watched={watched}
          progress={progress}
          onEdit={showEdit ? () => setEditItem(item) : undefined}
          editLabel={t('metadataEditor.title')}
        >
        </PosterFrame>
        <div className="mt-2">
          <h3 className="font-semibold text-sm line-clamp-2 group-hover:text-primary-300 transition-colors">
            {item.title}
          </h3>
          <CardFacts item={item} />
        </div>
      </Link>
    )
  }

  const renderSkeleton = () => (
    <div className="w-full" aria-hidden>
      <div className={`${aspectClass} rounded-card bg-fill animate-pulse`} />
      <div className="mt-2 h-3.5 w-3/4 rounded bg-fill animate-pulse" />
    </div>
  )

  let content: ReactNode
  let containerStyle: CSSProperties | undefined

  if (layout) {
    const totalRows = Math.ceil(totalCount / layout.columns)
    containerStyle = { height: Math.max(0, totalRows * layout.rowHeight - layout.gap) }
    const startRow = Math.min(range.start, Math.max(0, totalRows - 1))
    const endRow = Math.min(range.end, totalRows)
    const cells: ReactNode[] = []
    const jump = jumpTargetRef.current
    for (let row = startRow; row < endRow; row++) {
      const eager = jump != null && Math.abs(row - jump.row) <= OVERSCAN_ROWS + 5
      for (let col = 0; col < layout.columns; col++) {
        const index = row * layout.columns + col
        if (index >= totalCount) break
        const cellStyle: CSSProperties = {
          position: 'absolute',
          top: row * layout.rowHeight,
          left: col * (layout.colWidth + layout.gap),
          width: layout.colWidth,
          height: layout.cardHeight,
        }
        const item = index < media.length ? media[index] : null
        if (item) {
          cells.push(
            <div key={item.id} style={cellStyle}>
              {renderCard(item, eager)}
            </div>,
          )
        } else {
          cells.push(
            <div key={`skeleton-${index}`} style={cellStyle}>
              {renderSkeleton()}
            </div>,
          )
        }
      }
    }
    content = cells
  } else {
    const count = Math.min(totalCount, PREMEASURE_CELLS)
    containerStyle = { minHeight: reservedGridHeight(totalCount, remembered) }
    content = (
      <div className="poster-grid w-full">
        {Array.from({ length: count }, (_, i) => {
          const item = i < media.length ? media[i] : null
          return item ? (
            <div key={item.id} className="w-full">
              {renderCard(item, false)}
            </div>
          ) : (
            <div key={`skeleton-${i}`} className="w-full">
              {renderSkeleton()}
            </div>
          )
        })}
      </div>
    )
  }

  return (
    <>
      {errorAlert}
      <div
        ref={textProbeRef}
        aria-hidden
        className="absolute invisible pointer-events-none"
        style={{ width: layout?.colWidth ?? POSTER_CARD_WIDTH, top: -99999, left: -99999 }}
      >
        <div className="mt-2">
          <h3 className="font-semibold text-sm line-clamp-2">
            A Sufficiently Long Placeholder Title That Wraps Onto Two Lines
          </h3>
          <p className="hint">2000</p>
        </div>
      </div>
      <div ref={attachContainer} className="relative w-full" style={containerStyle}>
        {content}
      </div>

      {editItem &&
        (editItem.media_type === 'book_series' ? (
          <BookSeriesEditModal
            open={Boolean(editItem)}
            onClose={() => setEditItem(null)}
            seriesName={editItem.title}
            libraryId={editItem.library_id || undefined}
            onUpdated={() => {
              onMetadataUpdated?.(editItem.id)
            }}
          />
        ) : (
          <MediaMetadataModal
            open={Boolean(editItem)}
            onClose={() => setEditItem(null)}
            mediaId={editItem.id}
            mediaType={editItem.media_type}
            onUpdated={() => {
              onMetadataUpdated?.(editItem.id)
            }}
          />
        ))}
    </>
  )
}
