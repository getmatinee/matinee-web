// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Home page with the hero, the continue-watching and listening rows and the recently added media
'use client'

import { useEffect, useState, useRef, useCallback } from 'react'
import { useRouter } from 'next/navigation'
import dynamic from 'next/dynamic'
import MediaHubRow from '@/components/media/MediaHubRow'
import PosterCard from '@/components/media/PosterCard'
import MediaMetadataModal from '@/components/admin/MediaMetadataModal'
import { Button } from '@/components/ui/Button'
import { RetryAlert } from '@/components/ui/Alert'
import { api, invalidateApiCache } from '@/lib/api'
import { withPlaybackSummaries } from '@/lib/playbackSummary'
import { openMediaPlayer, type MediaPlayerPayload } from '@/lib/openMediaPlayer'
import { isSeriesType, libraryDetailPath, mediaDetailPath } from '@/lib/mediaRoutes'
import { POSTER_CARD_WIDTH, isSquareType, libraryCoverAspect, type CoverAspect } from '@/lib/posterLayout'
import { formatEpisodeSubtitle, formatEpisodeTitle } from '@/lib/episodeTitle'
import { isNativeApp } from '@/lib/runtimeConfig'
import { useOffline } from '@/lib/offline/OfflineProvider'
import { useCatalogItems, useLocalArtwork } from '@/lib/offline/useOfflineItem'
import type { DownloadedItem } from '@/lib/offline/catalog'
import { useLibraryJobs } from '@/lib/useLibraryJobs'
import { useRevalidateWhileVisible } from '@/lib/useRevalidateWhileVisible'
import { useMusicPlayerOptional } from '@/contexts/MusicPlayerContext'
import { useAuth } from '@/contexts/AuthContext'
import { canManageContent } from '@/lib/contentAccess'
import { useTranslation } from '@/lib/i18n'
import { useToast } from '@/lib/useToast'
import { progressPercent } from '@/lib/progressPercent'
import { libraryFlag } from '@/lib/librarySettings'
import { SectionHeading } from '@/components/ui/Typography'
import { EmptyState } from '@/components/ui/EmptyState'
import { Spinner } from '@/components/ui/Spinner'
import { createRequestSequence } from '@/lib/requestSequence'
import { homeScope, rememberHome, rememberedHome } from '@/lib/homeSnapshot'

const VideoPlayerModal = dynamic(() => import('@/components/player/VideoPlayerModal'), { ssr: false })

interface Library {
  id: string
  name: string
  library_type: string
  advanced_settings?: Record<string, unknown>
}

interface ContinueItem {
  media_file_id: string
  media_id: string
  current_time_seconds: number
  duration_seconds?: number
  progress_percent?: number
  watched?: boolean
  title: string
  poster_url?: string
  media_type: string
  library_id?: string
  square_poster?: boolean
  season_number?: number
  episode_number?: number
  episode_title?: string
}

interface HomeRows {
  libraries: Library[]
  libraryMedia: Record<string, any[]>
  continueItems: ContinueItem[]
  recentlyPlayedMusic: any[]
}

const NO_ROWS: HomeRows = { libraries: [], libraryMedia: {}, continueItems: [], recentlyPlayedMusic: [] }

function isContinueItem(item: ContinueItem): boolean {
  if (item.watched) return false
  if (item.media_type === 'audiobook' || item.media_type === 'music') return true
  return progressPercent(item) > 0 || item.current_time_seconds === 0
}

async function loadRecents(libraries: Library[], onMissing: () => void): Promise<Record<string, any[]>> {
  const recents = await Promise.all(
    libraries.map(async (library) => {
      try {
        const res = await api.get(`/libraries/${library.id}/recent`)
        return { id: library.id, items: (res.data.media || []) as any[] }
      } catch {
        onMissing()
        return { id: library.id, items: [] as any[] }
      }
    }),
  )
  const summarized = await withPlaybackSummaries(recents.flatMap((row) => row.items))
  const mediaEntries: Record<string, any[]> = {}
  let offset = 0
  for (const row of recents) {
    mediaEntries[row.id] = summarized.slice(offset, offset + row.items.length)
    offset += row.items.length
  }
  return mediaEntries
}

export default function Home() {
  const { user, account } = useAuth()
  const { t } = useTranslation()
  const toast = useToast()
  const router = useRouter()
  const [remembered] = useState(() => rememberedHome<HomeRows>())
  const [rows, setRows] = useState(remembered ?? NO_ROWS)
  const { libraries, libraryMedia, continueItems, recentlyPlayedMusic } = rows
  const rowsScopeRef = useRef<string | null>(null)
  const [loading, setLoading] = useState(!remembered)
  const [loadError, setLoadError] = useState(false)
  const [playerOpen, setPlayerOpen] = useState(false)
  const [playerMedia, setPlayerMedia] = useState<MediaPlayerPayload | null>(null)
  const [editItem, setEditItem] = useState<{ id: string; media_type: string } | null>(null)
  const refreshBusyRef = useRef(false)
  const refreshQueuedRef = useRef(false)
  const playRequestRef = useRef(createRequestSequence())
  const continueSequenceRef = useRef(createRequestSequence())
  const musicPlayer = useMusicPlayerOptional()
  const canEdit = canManageContent(user, account)
  const { isOffline } = useOffline()
  const catalogItems = useCatalogItems()
  const [native, setNative] = useState(false)
  useEffect(() => setNative(isNativeApp()), [])
  const offlineMode = native && isOffline
  const activeJobs = useLibraryJobs(canEdit && !offlineMode)
  const lastScanRefreshRef = useRef(0)
  const scanWasActiveRef = useRef(false)

  useEffect(() => {
    const sequence = playRequestRef.current
    return () => { sequence.next() }
  }, [user?.id])

  const refreshHomeMedia = useCallback(async () => {
    // Calls arriving mid-refresh fold into one follow-up run, so two refreshes never interleave their state commits
    if (refreshBusyRef.current) {
      refreshQueuedRef.current = true
      return
    }
    refreshBusyRef.current = true
    const continueSequence = continueSequenceRef.current
    do {
      refreshQueuedRef.current = false
      let failed = false
      const missing = () => {
        failed = true
        return null
      }
      const scope = homeScope()
      const continueTicket = continueSequence.next()
      const continueRequest = api.get<ContinueItem[]>('/playback/recent?limit=20').then(({ data }) => data || [], missing)
      try {
        const { data } = await api.get('/libraries')
        const libs: Library[] = data || []
        const [recents, recentlyContinued, recentMusic] = await Promise.all([
          loadRecents(libs, missing),
          continueRequest,
          libs.some((library) => library.library_type === 'music')
            ? api.get('/music/recent', { params: { limit: 12 } }).then((res) => res.data || [], () => [])
            : [],
        ])
        // All rows change in one step, or a library being scanned shows its placeholder row while the rest still loads
        const continued = continueSequence.isCurrent(continueTicket) ? recentlyContinued?.filter(isContinueItem) : null
        rowsScopeRef.current = failed ? null : scope
        setRows((current) => ({
          libraries: libs,
          libraryMedia: recents,
          continueItems: continued ?? current.continueItems,
          recentlyPlayedMusic: recentMusic,
        }))
      } catch {
        failed = true
      }
      setLoading(false)
      setLoadError(failed)
    } while (refreshQueuedRef.current)
    refreshBusyRef.current = false
  }, [])

  useEffect(() => {
    if (rowsScopeRef.current) rememberHome(rowsScopeRef.current, rows)
  }, [rows])

  const handlePlay = useCallback(
    async (opts: {
      mediaId: string
      mediaType: string
      title: string
      seriesTitle?: string
      posterUrl?: string
      mediaFileId?: string
      startTime?: number
    }) => {
      const sequence = playRequestRef.current
      const ticket = sequence.next()
      try {
        if (opts.mediaType === 'music' || opts.mediaType === 'audiobook') {
          const { data: album } = await api.get(`/media/${opts.mediaId}`)
          if (sequence.isCurrent(ticket)) musicPlayer?.playAlbum(album, { fileId: opts.mediaFileId, startTime: opts.startTime })
          return
        }
        const payload = await openMediaPlayer(opts)
        if (payload && sequence.isCurrent(ticket)) {
          setPlayerMedia(payload)
          setPlayerOpen(true)
        }
      } catch {
        if (sequence.isCurrent(ticket)) toast.error('player.startFailed')
      }
    },
    [musicPlayer, toast],
  )

  useEffect(() => {
    if (!offlineMode) void refreshHomeMedia()
  }, [refreshHomeMedia, offlineMode])

  useEffect(() => {
    const handleLibraryChange = () => {
      refreshHomeMedia()
    }
    window.addEventListener('libraryChanged', handleLibraryChange)
    return () => window.removeEventListener('libraryChanged', handleLibraryChange)
  }, [refreshHomeMedia])

  // Rides the jobs feed's one-second ticks instead of polling, refreshing at most every ten seconds and once more when the last scan ends
  useEffect(() => {
    const scanning = Object.values(activeJobs).some((job) => job.job_type === 'scan')
    const ended = !scanning && scanWasActiveRef.current
    scanWasActiveRef.current = scanning
    if (!ended && !(scanning && Date.now() - lastScanRefreshRef.current >= 10000)) return
    lastScanRefreshRef.current = Date.now()
    // The rows are cached for longer than the ten seconds between two refreshes
    invalidateApiCache('/libraries')
    refreshHomeMedia()
  }, [activeJobs, refreshHomeMedia])

  // Only an admin sees a scan end, so everybody's open home asks again by itself for what a scan added
  useRevalidateWhileVisible(refreshHomeMedia, !offlineMode)

  const audioTrackId = musicPlayer?.currentTrack?.mediaFileId ?? null
  const prevAudioTrackId = useRef<string | null>(null)
  useEffect(() => {
    if (prevAudioTrackId.current && !audioTrackId) {
      refreshHomeMedia()
    }
    prevAudioTrackId.current = audioTrackId
  }, [audioTrackId, refreshHomeMedia])

  // The row drops the card at once, a refresh asked before the removal cannot bring it back, and a failed request can
  const hideFromContinue = useCallback(
    async (mediaId: string) => {
      continueSequenceRef.current.next()
      setRows((current) => ({ ...current, continueItems: current.continueItems.filter((item) => item.media_id !== mediaId) }))
      try {
        await api.delete(`/playback/recent/${mediaId}`)
        continueSequenceRef.current.next()
        toast.success('home.removedFromContinue')
      } catch {
        toast.error('home.removeFromContinueFailed')
        void refreshHomeMedia()
      }
    },
    [refreshHomeMedia, toast],
  )

  const continueWatchingItems = continueItems.filter((item) => item.media_type !== 'audiobook' && item.media_type !== 'music')
  const continueListeningItems = continueItems.filter((item) => item.media_type === 'audiobook' || item.media_type === 'music')

  if (offlineMode) {
    const readyItems = catalogItems.filter((item) => item.status === 'ready')
    const rows = new Map<string, DownloadedItem[]>()
    for (const item of readyItems) {
      const key = item.libraryName || ''
      rows.set(key, [...(rows.get(key) ?? []), item])
    }

    return (
      <div className="min-w-0 w-full max-w-full space-y-8 pb-24">
        {readyItems.length === 0 ? (
          <EmptyState>{t('downloads.empty')}</EmptyState>
        ) : (
          Array.from(rows.entries()).map(([libraryName, rowItems]) => (
            <MediaHubRow
              key={libraryName || 'offline-downloads'}
              title={libraryName || t('common.downloads')}
              aspect={rowItems.every((item) => isSquareType(item.mediaType)) ? 'square' : 'poster'}
            >
              {rowItems.map((item) => (
                <OfflinePosterCard key={item.mediaId} item={item} />
              ))}
            </MediaHubRow>
          ))
        )}
      </div>
    )
  }

  return (
    <div className="min-w-0 w-full max-w-full space-y-8 pb-24">
      {loadError && (
        <RetryAlert retryLabel={t('common.retry')} onRetry={() => void refreshHomeMedia()}>
          {t('home.loadFailed')}
        </RetryAlert>
      )}

      {continueWatchingItems.length > 0 && (
        <MediaHubRow title={t('home.continueWatching')}>
          {continueWatchingItems.map((item) => (
            <PosterCard
              key={item.media_file_id}
              item={{
                id: item.media_id,
                title: item.title,
                poster_url: item.poster_url,
                media_type: item.media_type,
                square_poster: item.square_poster,
                playback_state: {
                  current_time_seconds: item.current_time_seconds,
                  duration_seconds: item.duration_seconds,
                  progress_percent: item.progress_percent,
                  watched: item.watched ?? false,
                },
              }}
              subtitle={
                formatEpisodeSubtitle(item.season_number, item.episode_number, item.episode_title) ||
                undefined
              }
              href={mediaDetailPath(item.media_type, item.media_id)}
              onPlay={() =>
                handlePlay({
                  mediaId: item.media_id,
                  mediaType: item.media_type,
                  title: formatEpisodeTitle(
                    item.title,
                    item.season_number,
                    item.episode_number,
                    item.episode_title,
                  ),
                  seriesTitle: isSeriesType(item.media_type) ? item.title : undefined,
                  posterUrl: item.poster_url,
                  mediaFileId: item.media_file_id,
                  startTime: item.current_time_seconds,
                })
              }
              onEdit={
                canEdit
                  ? () => setEditItem({ id: item.media_id, media_type: item.media_type })
                  : undefined
              }
              onRemove={() => void hideFromContinue(item.media_id)}
              removeLabel={t('home.removeFromContinueWatching')}
            />
          ))}
        </MediaHubRow>
      )}

      {continueListeningItems.length > 0 && (
        <MediaHubRow title={t('home.continueListening')} aspect="square">
          {continueListeningItems.map((item) => (
            <PosterCard
              key={item.media_file_id}
              item={{
                id: item.media_id,
                title: item.title,
                poster_url: item.poster_url,
                media_type: item.media_type,
                playback_state: {
                  current_time_seconds: item.current_time_seconds,
                  duration_seconds: item.duration_seconds,
                  progress_percent: item.progress_percent,
                  watched: item.watched ?? false,
                },
              }}
              href={mediaDetailPath(item.media_type, item.media_id)}
              onPlay={() =>
                handlePlay({
                  mediaId: item.media_id,
                  mediaType: item.media_type,
                  title: item.title,
                  mediaFileId: item.media_file_id,
                  startTime: item.current_time_seconds,
                })
              }
              onEdit={
                canEdit
                  ? () => setEditItem({ id: item.media_id, media_type: item.media_type })
                  : undefined
              }
              onRemove={() => void hideFromContinue(item.media_id)}
              removeLabel={t('home.removeFromContinueListening')}
            />
          ))}
        </MediaHubRow>
      )}

      {!offlineMode && recentlyPlayedMusic.length > 0 && (
        <MediaHubRow title={t('home.recentlyPlayed')} aspect="square">
          {recentlyPlayedMusic.map((item: any) => (
            <PosterCard
              key={item.id}
              item={{
                id: item.id,
                title: item.title,
                poster_url: item.poster_url,
                media_type: item.media_type || 'music',
              }}
              href={mediaDetailPath(item.media_type || 'music', item.id)}
              onPlay={() =>
                handlePlay({
                  mediaId: item.id,
                  mediaType: item.media_type || 'music',
                  title: item.title,
                })
              }
              onEdit={
                canEdit
                  ? () => setEditItem({ id: item.id, media_type: item.media_type || 'music' })
                  : undefined
              }
            />
          ))}
        </MediaHubRow>
      )}

      {loading && (
        <EmptyState icon={<Spinner size="md" />}>{t('home.loadingLibraries')}</EmptyState>
      )}

      {!loading && !loadError && libraries.length === 0 && (
        <EmptyState>
          {canEdit ? (
            <>
              <SectionHeading className="mb-2 text-white">{t('home.addFirstLibraryTitle')}</SectionHeading>
              <p className="mb-6">{t('home.addFirstLibraryHint')}</p>
              <Button
                variant="primary"
                onClick={() => window.dispatchEvent(new CustomEvent('openLibraryWizard'))}
              >
                {t('home.addLibrary')}
              </Button>
            </>
          ) : (
            <p>{t('home.noLibrariesAvailable')}</p>
          )}
        </EmptyState>
      )}

      {libraries.map((library) => {
        if (!libraryFlag(library.advanced_settings, 'show_recently_added', true)) return null
        const items = libraryMedia[library.id] || []
        const scanning = activeJobs[library.id]?.job_type === 'scan'
        if (items.length === 0 && !scanning) return null

        const aspect = libraryCoverAspect(library)
        if (items.length === 0) {
          return (
            <MediaHubRow
              key={library.id}
              title={t('home.recentlyAddedIn', { name: library.name })}
              subtitle={t('home.scanning')}
              href={libraryDetailPath(library.id, { sort: 'created_at_desc' })}
              aspect={aspect}
            >
              {Array.from({ length: 8 }, (_, index) => (
                <PosterCardSkeleton key={index} aspect={aspect} />
              ))}
            </MediaHubRow>
          )
        }

        return (
          <MediaHubRow
            key={library.id}
            title={t('home.recentlyAddedIn', { name: library.name })}
            href={libraryDetailPath(library.id, { sort: 'created_at_desc' })}
            aspect={aspect}
          >
            {items.map((item) => (
              <PosterCard
                key={item.id}
                item={{
                  id: item.id,
                  title: item.title,
                  poster_url: item.poster_url,
                  release_date: item.release_date,
                  media_type: item.media_type,
                  square_poster: item.square_poster,
                  playback_state: item.playback_state,
                }}
                href={mediaDetailPath(item.media_type, item.id)}
                onEdit={
                  canEdit
                    ? () => setEditItem({ id: item.id, media_type: item.media_type })
                    : undefined
                }
              />
            ))}
          </MediaHubRow>
        )
      })}

      <VideoPlayerModal
        open={playerOpen && playerMedia !== null}
        onClose={() => {
          setPlayerOpen(false)
          setPlayerMedia(null)
        }}
        onPlaybackEnd={refreshHomeMedia}
        title={playerMedia?.title || ''}
        seriesTitle={playerMedia?.seriesTitle}
        seriesMediaId={playerMedia?.seriesMediaId}
        posterUrl={playerMedia?.posterUrl}
        onGoToSeries={(seriesId) => {
          setPlayerOpen(false)
          setPlayerMedia(null)
          router.push(mediaDetailPath('tv_series', seriesId))
        }}
        mediaFileId={playerMedia?.mediaFileId}
        parts={playerMedia?.parts}
        startTime={playerMedia?.startTime}
      />

      {editItem && (
        <MediaMetadataModal
          open={Boolean(editItem)}
          onClose={() => setEditItem(null)}
          mediaId={editItem.id}
          mediaType={editItem.media_type}
          onUpdated={() => {
            refreshHomeMedia()
          }}
        />
      )}
    </div>
  )
}

function PosterCardSkeleton({ aspect }: { aspect: CoverAspect }) {
  return (
    <div className="flex-shrink-0" style={{ width: POSTER_CARD_WIDTH }} aria-hidden>
      <div
        className={`${aspect === 'square' ? 'aspect-square' : 'aspect-[2/3]'} rounded-card bg-fill animate-pulse`}
      />
      <div className="mt-2 h-3.5 w-3/4 rounded bg-fill animate-pulse" />
    </div>
  )
}

// Reads its artwork from the device, not the server
function OfflinePosterCard({ item }: { item: DownloadedItem }) {
  const poster = useLocalArtwork(item.artwork.poster)
  return (
    <PosterCard
      item={{
        id: item.mediaId,
        title: item.title,
        poster_url: poster ?? undefined,
        media_type: item.mediaType,
      }}
      href={mediaDetailPath(item.mediaType, item.mediaId)}
    />
  )
}

