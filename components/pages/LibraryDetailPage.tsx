// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// One library's progressively loaded, sortable media grid with the alphabet jump bar

'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { libraryCoverAspect } from '@/lib/posterLayout'
import MediaGrid, { type MediaGridScrollApi } from '@/components/MediaGrid'
import ArtistCard from '@/components/music/ArtistCard'
import GenreSelect, { useGenreOptions } from '@/components/libraries/GenreSelect'
import ScrollableMediaLibrary from '@/components/libraries/ScrollableMediaLibrary'
import SortSelect from '@/components/libraries/SortSelect'
import { Tabs } from '@/components/ui/Tabs'
import { RetryAlert } from '@/components/ui/Alert'
import { EmptyState } from '@/components/ui/EmptyState'
import { Spinner } from '@/components/ui/Spinner'
import { apiErrorStatus } from '@/lib/apiError'
import { isAudioLibrary } from '@/lib/mediaTypes'
import { useTranslation } from '@/lib/i18n'
import { usePageTitle } from '@/lib/usePageTitle'
import { api, fetchAllPages } from '@/lib/api'
import { useLibraryJobEnd } from '@/lib/useLibraryJobs'
import { useOffline } from '@/lib/offline/OfflineProvider'
import { useProgressiveMedia } from '@/lib/useProgressiveMedia'
import { useRevalidateWhileVisible } from '@/lib/useRevalidateWhileVisible'
import { useScrollRestore } from '@/lib/useScrollRestore'
import { libraryVisitTab, saveLibraryVisitTab } from '@/lib/libraryVisit'
import {
  getSortSpec,
  isLibrarySortValue,
  useLibraryGenre,
  useLibrarySort,
  LIBRARY_SORT_OPTIONS,
  type LibrarySortValue,
} from '@/lib/librarySort'
import { findScrollParent } from '@/lib/scroll'
import { ListPageHeader } from '@/components/media/ListPageHeader'
import { countText } from '@/lib/countText'

interface LibraryDetailPageProps {
  libraryId: string
  initialSort?: string
  initialGenre?: string
}

export default function LibraryDetailPage({ libraryId, initialSort, initialGenre }: LibraryDetailPageProps) {
  const { t } = useTranslation()
  const { isOffline } = useOffline()
  const [library, setLibrary] = useState<any>(null)
  const [libLoading, setLibLoading] = useState(true)
  usePageTitle(library?.name)
  const [libFailed, setLibFailed] = useState(false)
  const [libReloadKey, setLibReloadKey] = useState(0)
  const [musicTab, setMusicTab] = useState<'albums' | 'artists'>('albums')
  const [artists, setArtists] = useState<any[]>([])
  const [artistsLoading, setArtistsLoading] = useState(false)
  const [artistsFailed, setArtistsFailed] = useState(false)
  const artistsLoadedForRef = useRef<string | null>(null)
  const [sort, setSort] = useLibrarySort(libraryId ?? 'library', 'title_asc')
  const [genre, setGenre] = useLibraryGenre(libraryId ?? 'library')
  const [override, setOverride] = useState<LibrarySortValue | null>(
    isLibrarySortValue(initialSort) ? initialSort : null,
  )
  const overrideKey = `${libraryId}|${initialSort ?? ''}`
  const overrideKeyRef = useRef(overrideKey)
  if (overrideKeyRef.current !== overrideKey) {
    overrideKeyRef.current = overrideKey
    const next = isLibrarySortValue(initialSort) ? initialSort : null
    if (override !== next) setOverride(next)
  }
  const chosenSort = override ?? sort
  const changeSort = useCallback(
    (value: LibrarySortValue) => {
      setOverride(null)
      setSort(value)
    },
    [setSort],
  )
  // Genre chips on a detail page preset the filter the same way, for this visit only
  const [genreOverride, setGenreOverride] = useState<string | null>(initialGenre ?? null)
  const genreKey = `${libraryId}|${initialGenre ?? ''}`
  const genreKeyRef = useRef(genreKey)
  if (genreKeyRef.current !== genreKey) {
    genreKeyRef.current = genreKey
    const next = initialGenre ?? null
    if (genreOverride !== next) setGenreOverride(next)
  }
  const chosenGenre = genreOverride ?? genre
  const changeGenre = useCallback(
    (value: string) => {
      setGenreOverride(null)
      setGenre(value)
    },
    [setGenre],
  )
  const rootRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    if (!libraryId) return
    setLibLoading(true)
    setLibFailed(false)
    api
      .get(`/libraries/${libraryId}`)
      .then((res) => setLibrary(res.data))
      .catch((err) => {
        setLibrary(null)
        setLibFailed(apiErrorStatus(err) !== 404)
      })
      .finally(() => setLibLoading(false))
  }, [libraryId, libReloadKey])

  useEffect(() => {
    const reloadLibrary = () => setLibReloadKey((key) => key + 1)
    window.addEventListener('libraryChanged', reloadLibrary)
    return () => window.removeEventListener('libraryChanged', reloadLibrary)
  }, [])

  const libType = library?.library_type
  const isTv = libType === 'tv'
  const isMusicLibrary = libType === 'music'
  const isAudio = isAudioLibrary(libType)
  const endpoint = isTv ? '/tv' : isAudio ? (libType === 'audiobooks' ? '/audiobooks' : '/music') : '/media'
  const groupBookSeries =
    libType === 'audiobooks' && library?.advanced_settings?.group_book_series !== false
  const genres = useGenreOptions(libType ? { library_id: libraryId } : null)
  const sortOptions = isAudio
    ? LIBRARY_SORT_OPTIONS.filter(
        (option) =>
          option.value !== 'rating_desc' &&
          (libType !== 'audiobooks' || option.value !== 'release_desc'),
      )
    : LIBRARY_SORT_OPTIONS
  const activeSort =
    chosenSort && !sortOptions.some((option) => option.value === chosenSort) ? 'title_asc' : chosenSort

  const loadArtists = useCallback(async () => {
    const firstLoad = artistsLoadedForRef.current !== libraryId
    artistsLoadedForRef.current = libraryId
    if (firstLoad) {
      setArtistsLoading(true)
      setArtistsFailed(false)
    }
    try {
      setArtists(await fetchAllPages('/music/artists', { library_id: libraryId }))
    } catch {
      if (!firstLoad) return
      artistsLoadedForRef.current = null
      setArtists([])
      setArtistsFailed(true)
    } finally {
      if (firstLoad) setArtistsLoading(false)
    }
  }, [libraryId])

  useEffect(() => {
    if (!isMusicLibrary || musicTab !== 'artists' || !libraryId) return
    if (artistsLoadedForRef.current !== libraryId) void loadArtists()
  }, [isMusicLibrary, musicTab, libraryId, loadArtists])

  useEffect(() => {
    setMusicTab(libraryVisitTab(libraryId))
    artistsLoadedForRef.current = null
  }, [libraryId])

  const spec = activeSort ? getSortSpec(activeSort) : null
  const libraryReady = library?.id === libraryId
  const showJumpBar = activeSort === 'title_asc'

  const {
    items: media,
    total,
    loadedCount,
    loading: mediaLoading,
    loadingMore,
    error: mediaError,
    refreshItem,
    reload,
    revalidate,
    prioritize,
    letters,
  } = useProgressiveMedia(
    endpoint,
    {
      library_id: libraryId,
      sort: spec?.sort,
      order: spec?.order,
      ...(groupBookSeries ? { group: 1 } : {}),
      ...(chosenGenre ? { genre: chosenGenre } : {}),
    },
    {
      withPlaybackSummary: !isMusicLibrary,
      withLetters: showJumpBar,
      enabled: libraryReady && spec !== null && genre !== null,
    },
  )

  const resetKeyRef = useRef<string | null>(null)
  useEffect(() => {
    const key = `${libraryId}|${activeSort ?? ''}|${chosenGenre ?? ''}`
    if (resetKeyRef.current === null) {
      resetKeyRef.current = key
      return
    }
    if (resetKeyRef.current === key) return
    resetKeyRef.current = key
    const root = rootRef.current
    if (!root) return
    const scroller = findScrollParent(root)
    if (scroller) scroller.scrollTop = 0
    else window.scrollTo(0, 0)
  }, [libraryId, activeSort, chosenGenre])

  const onItemUpdated = useCallback(
    (id?: string) => {
      if (!id) return
      if (id.startsWith('series:')) reload()
      else refreshItem(id)
    },
    [refreshItem, reload],
  )

  const scrollApiRef = useRef<MediaGridScrollApi | null>(null)
  const restoreReady = Boolean(activeSort) && libraryReady && genre !== null && !mediaLoading
  const artistsActive = isMusicLibrary && musicTab === 'artists'
  const refreshContent = useCallback(() => {
    revalidate()
    if (artistsActive) void loadArtists()
    else artistsLoadedForRef.current = null
  }, [revalidate, artistsActive, loadArtists])
  useRevalidateWhileVisible(refreshContent, !isOffline)
  useLibraryJobEnd(libraryId, refreshContent)
  useScrollRestore(
    `library:${libraryId}|${activeSort ?? ''}|${chosenGenre ?? ''}|${musicTab}`,
    artistsActive ? libraryReady && !artistsLoading && artistsLoadedForRef.current === libraryId : restoreReady,
    rootRef,
    scrollApiRef,
    prioritize,
    !artistsActive,
  )

  if (!library) {
    if (libLoading) return <EmptyState icon={<Spinner size="md" />}>{t('libraryPage.loadingLibrary')}</EmptyState>
    if (libFailed) {
      return (
        <RetryAlert retryLabel={t('common.retry')} onRetry={() => setLibReloadKey((key) => key + 1)}>
          {t('libraryPage.loadFailed')}
        </RetryAlert>
      )
    }
    return <EmptyState>{t('libraryPage.notFound')}</EmptyState>
  }

  const firstPageLoading = !activeSort || !libraryReady || genre === null || mediaLoading
  const displayItems = firstPageLoading ? [] : media
  const itemCount = total

  return (
    <div ref={rootRef} className="space-y-8 pb-24">
      <section>
        <ListPageHeader
          className="mb-4"
          title={library.name}
          count={
            artistsActive
              ? !artistsLoading && artists.length > 0
                ? countText(t, 'artists', artists.length)
                : undefined
              : !firstPageLoading && itemCount > 0
                ? loadingMore
                  ? `${loadedCount} / ${total}`
                  : countText(t, 'titles', itemCount)
                : undefined
          }
          tabs={
            isMusicLibrary ? (
              <Tabs
                rule={false}
                active={musicTab}
                onChange={(id) => {
                  const tab = id as 'albums' | 'artists'
                  saveLibraryVisitTab(libraryId, tab)
                  setMusicTab(tab)
                }}
                items={[
                  { id: 'albums', label: t('mediaType.albums') },
                  { id: 'artists', label: t('mediaType.artists') },
                ]}
              />
            ) : undefined
          }
          controls={
            artistsActive ? undefined : (
              <>
                <GenreSelect genres={genres} value={chosenGenre} onChange={changeGenre} />
                <SortSelect value={activeSort ?? 'title_asc'} onChange={changeSort} options={sortOptions} />
              </>
            )
          }
        />
        {artistsActive ? (
          artistsLoading ? (
            <p className="body-secondary">{t('common.loading')}</p>
          ) : artistsFailed ? (
            <RetryAlert retryLabel={t('common.retry')} onRetry={() => void loadArtists()}>
              {t('libraryPage.artistsLoadFailed')}
            </RetryAlert>
          ) : artists.length === 0 ? (
            <p className="body-secondary">{t('artists.empty')}</p>
          ) : (
            <div className="artist-grid">
              {artists.map((a: any) => (
                <ArtistCard
                  key={a.name}
                  name={a.name}
                  posterUrl={a.poster_url}
                  albumCount={a.album_count}
                  libraryId={libraryId}
                />
              ))}
            </div>
          )
        ) : (
          <ScrollableMediaLibrary
            items={displayItems}
            enabled={showJumpBar}
            onPrioritize={prioritize}
            scrollApiRef={scrollApiRef}
            rawLetters={groupBookSeries}
            serverLetters={letters}
          >
            <MediaGrid
              media={displayItems}
              trailingSkeletons={firstPageLoading ? 24 : 0}
              scrollApiRef={scrollApiRef}
              aspectRatio={libraryCoverAspect(library)}
              error={mediaError}
              onRetry={reload}
              onVisibleEnd={prioritize}
              onMetadataUpdated={onItemUpdated}
            />
          </ScrollableMediaLibrary>
        )}
      </section>
    </div>
  )
}
