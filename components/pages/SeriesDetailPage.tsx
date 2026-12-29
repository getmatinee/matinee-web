// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Series detail page with the band, the season line and the episode list, plus per-season downloads and metadata editing
'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import Image from 'next/image'
import dynamic from 'next/dynamic'
import { api } from '@/lib/api'
import { useAssetSrc } from '@/lib/useAssetSrc'
import { useAuth } from '@/contexts/AuthContext'
import { canManageContent } from '@/lib/contentAccess'
import { useTranslation } from '@/lib/i18n'
import { useToast } from '@/lib/useToast'
import MediaDetailHero from '@/components/media/MediaDetailHero'
import CoverPlaceholder from '@/components/media/CoverPlaceholder'
import MediaMetadataModal from '@/components/admin/MediaMetadataModal'
import EpisodeMetadataModal from '@/components/admin/EpisodeMetadataModal'
import AddToListButton from '@/components/media/AddToListButton'
import Credits from '@/components/media/Credits'
import CastRail from '@/components/media/CastRail'
import { DetailFacts, RatingFact } from '@/components/media/DetailFacts'
import RelatedMediaRow from '@/components/media/RelatedMediaRow'
import ExtrasRail from '@/components/media/ExtrasRail'
import AgeRating from '@/components/media/AgeRating'
import GenreLinks from '@/components/media/GenreLinks'
import DownloadButton from '@/components/offline/DownloadButton'
import DownloadOptionsModal, {
  type DownloadSeasonOption,
} from '@/components/offline/DownloadOptionsModal'
import { useOffline } from '@/lib/offline/OfflineProvider'
import { getItemSnapshot, loadCatalog, offlineSeasons } from '@/lib/offline/catalog'
import { useLocalArtwork, useOfflineItem } from '@/lib/offline/useOfflineItem'
import { enqueueDownload, type DownloadRequest } from '@/lib/offline/downloadManager'
import { localeToIso6392B } from '@/lib/trackLabels'
import { usePlaybackPreferences } from '@/lib/usePlaybackPreferences'
import { episodeName, formatEpisodeTitle } from '@/lib/episodeTitle'
import { coverAspect } from '@/lib/posterLayout'
import { fetchSeriesResume } from '@/lib/openMediaPlayer'
import { openingSeason, seasonLabel } from '@/lib/seasons'
import { seriesPlayLabelKey, seriesResumeEpisode, type SeriesResume } from '@/lib/seriesResume'
import { fileUnavailable } from '@/lib/mediaFiles'
import { setWatched } from '@/lib/watched'
import { buildCredits } from '@/lib/credits'
import { languageNameIn } from '@/lib/languageNames'
import { releaseYear } from '@/lib/format'
import { useLibraryJobEnd } from '@/lib/useLibraryJobs'
import { useMediaExtended } from '@/lib/useMediaExtended'
import { useRevalidateWhileVisible } from '@/lib/useRevalidateWhileVisible'
import { FiCheck, FiChevronDown, FiEdit2, FiPlay, FiRotateCcw } from 'react-icons/fi'
import { RetryAlert } from '@/components/ui/Alert'
import { EmptyState } from '@/components/ui/EmptyState'
import { Spinner } from '@/components/ui/Spinner'
import { apiErrorStatus } from '@/lib/apiError'
import { Button, IconButton } from '@/components/ui/Button'
import { MoreMenu } from '@/components/ui/MoreMenu'
import { Tabs } from '@/components/ui/Tabs'
import { ProgressBar } from '@/components/ui/ProgressBar'
import { SectionHeading } from '@/components/ui/Typography'
import { countText } from '@/lib/countText'

const VideoPlayerModal = dynamic(() => import('@/components/player/VideoPlayerModal'), { ssr: false })

type FilePlaybackState = {
  media_file_id: string
  current_time_seconds?: number
  duration_seconds?: number
  progress_percent?: number
  watched: boolean
}

function EpisodeRow({
  episode,
  state,
  available,
  downloaded,
  localStillPath,
  isOffline,
  canEdit,
  onEdit,
  onPlay,
  onToggleWatched,
}: {
  episode: any
  state?: FilePlaybackState
  available: boolean
  downloaded: boolean
  localStillPath?: string
  isOffline: boolean
  canEdit: boolean
  onEdit: () => void
  onPlay: () => void
  onToggleWatched?: () => void
}) {
  const { t } = useTranslation()
  const localStill = useLocalArtwork(localStillPath)
  const { src: remoteStill, onError: onStillError } = useAssetSrc(episode.still_url, undefined, 480)
  const progress = state?.progress_percent ?? 0
  const watched = state?.watched
  const inProgress = !watched && progress > 0
  const name = episodeName(episode.title)
  const episodeLabel = t('seriesDetail.episodeNumber', { number: String(episode.episode_number ?? 0) })
  const still = isOffline ? localStill : (remoteStill ?? null)
  const unavailable = !isOffline && fileUnavailable(episode)
  const playable = Boolean(episode.media_file_id) && available && !unavailable
  const playLabel = inProgress ? t('detailCommon.resume') : watched ? t('detailCommon.replay') : t('common.play')
  const title = name || episodeLabel
  const watchedLabel = watched ? t('watched.markUnwatched') : t('watched.markWatched')

  return (
    <li
      id={`episode-${episode.id}`}
      className={`group relative -mx-3 grid grid-cols-[7rem_minmax(0,1fr)_auto] gap-x-3 rounded-control px-3 py-4 transition-colors sm:grid-cols-[12rem_minmax(0,1fr)_auto] sm:gap-x-6 ${
        playable ? 'hover:bg-fill' : 'opacity-40'
      }`}
    >
      <div className="relative aspect-video self-start overflow-hidden rounded-control bg-surface-2">
        {still ? (
          <Image src={still} alt="" fill sizes="192px" className="object-cover" onError={onStillError} unoptimized />
        ) : (
          <CoverPlaceholder />
        )}
        {playable && (
          <span
            aria-hidden
            className="theme-dark absolute inset-0 flex items-center justify-center bg-scrim-40 opacity-0 transition-opacity group-hover:opacity-100"
          >
            <FiPlay className="size-8 text-white" />
          </span>
        )}
        {inProgress && (
          <span className="absolute inset-x-2 bottom-2">
            <ProgressBar value={progress} height="xs" />
          </span>
        )}
      </div>
      <div className="min-w-0">
        <h3 className="text-base font-semibold sm:text-lg">
          {playable ? (
            <button
              type="button"
              onClick={onPlay}
              aria-label={name ? `${playLabel} ${episodeLabel} ${name}` : `${playLabel} ${episodeLabel}`}
              className="text-left after:absolute after:inset-0 after:rounded-control focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:outline-primary-300 group-hover:text-primary-300"
            >
              {title}
            </button>
          ) : (
            title
          )}
        </h3>
        <p className="caption mt-1 flex flex-wrap items-center gap-x-3">
          {name && <span>{episodeLabel}</span>}
          {episode.duration_minutes ? <span>{t('detailCommon.minutes', { count: String(episode.duration_minutes) })}</span> : null}
          {watched && <span className="text-primary-300">{t('detailCommon.watched')}</span>}
          {downloaded && <span>{t('offline.downloaded')}</span>}
          {unavailable && (
            <span className="text-warning-300" title={t('detailCommon.fileMissing')}>
              {t('detailCommon.fileUnavailable')}
            </span>
          )}
        </p>
        {episode.overview && <p className="body-secondary mt-2 line-clamp-2 max-w-prose">{episode.overview}</p>}
      </div>
      <div className="relative z-10 flex items-start gap-1">
        {onToggleWatched && episode.media_file_id && (
          <span className={canEdit ? 'hidden sm:contents' : 'contents'}>
            <IconButton aria-label={watchedLabel} title={watchedLabel} onClick={onToggleWatched}>
              {watched ? <FiRotateCcw className="size-5" /> : <FiCheck className="size-5" />}
            </IconButton>
          </span>
        )}
        {canEdit && (
          <>
            <span className="hidden sm:contents">
              <IconButton aria-label={t('seriesDetail.editEpisodeMetadata')} title={t('seriesDetail.editEpisodeMetadata')} onClick={onEdit}>
                <FiEdit2 className="size-5" />
              </IconButton>
            </span>
            <span className="contents sm:hidden">
              <MoreMenu
                iconTrigger
                actions={[
                  ...(onToggleWatched && episode.media_file_id ? [{ label: watchedLabel, onSelect: onToggleWatched }] : []),
                  { label: t('seriesDetail.editEpisodeMetadata'), onSelect: onEdit },
                ]}
              />
            </span>
          </>
        )}
      </div>
    </li>
  )
}

// Lifts the season number onto the episode, since the episode payload may omit it
function seasonOfEpisode(seasons: any[], episodeId?: string): number | null {
  if (!episodeId) return null
  return seasons.find((season) => season.episodes?.some((episode: any) => episode.id === episodeId))?.season_number ?? null
}

function findEpisode(seasons: any[], match: (episode: any) => boolean): any | null {
  for (const season of seasons) {
    for (const episode of season?.episodes || []) {
      if (episode?.media_file_id && match(episode)) {
        return { ...episode, season_number: episode.season_number ?? season.season_number }
      }
    }
  }
  return null
}

interface SeriesDetailPageProps {
  mediaId: string
  episodeId?: string
}

export default function SeriesDetailPage({ mediaId, episodeId }: SeriesDetailPageProps) {
  const { user, account } = useAuth()
  const { isOffline } = useOffline()
  const { t, languageTag } = useTranslation()
  const toast = useToast()
  const seriesId = mediaId
  const [downloadOptionsOpen, setDownloadOptionsOpen] = useState(false)
  const [series, setSeries] = useState<any | null>(null)
  const { src: posterSrc, onError: posterFailed } = useAssetSrc(series?.poster_url, series?.updated_at, 480)
  const { src: backdropSrc } = useAssetSrc(series?.backdrop_url, series?.updated_at, 1920)
  const [fileStates, setFileStates] = useState<Record<string, FilePlaybackState>>({})
  const [loading, setLoading] = useState(true)
  const [loadFailure, setLoadFailure] = useState<'notFound' | 'failed' | null>(null)
  const [reloadKey, setReloadKey] = useState(0)
  const [selectedSeason, setSelectedSeason] = useState<number | null>(null)
  const [playerEpisode, setPlayerEpisode] = useState<any | null>(null)
  const [playerOpen, setPlayerOpen] = useState(false)
  const { preferredAudio } = usePlaybackPreferences()
  const [episodeEditId, setEpisodeEditId] = useState<string | null>(null)
  const [seriesEditOpen, setSeriesEditOpen] = useState(false)
  const [resume, setResume] = useState<SeriesResume | null>(null)
  const { details, cast } = useMediaExtended(seriesId, !isOffline)
  const actionsRef = useRef<HTMLDivElement>(null)
  const [listPickerOpen, setListPickerOpen] = useState(false)
  const [seasonInfoOpen, setSeasonInfoOpen] = useState(false)

  const refreshPlaybackState = useCallback(async () => {
    if (!seriesId) return
    try {
      const { data: states } = await api.get(`/playback/media/${seriesId}`)
      const map: Record<string, FilePlaybackState> = {}
      ;(states || []).forEach((s: FilePlaybackState) => {
        map[s.media_file_id] = s
      })
      setFileStates(map)
    } catch {

    }
    if (isOffline) return
    const next = await fetchSeriesResume(seriesId)
    setResume(next)
    return next
  }, [seriesId, isOffline])

  const loadedForRef = useRef<string | null>(null)
  const linkedEpisodeRef = useRef(episodeId)
  linkedEpisodeRef.current = episodeId

  // Only a first load reports loading and picks the season, so a refresh leaves the page and the viewer's season alone
  useEffect(() => {
    let cancelled = false
    const firstLoad = loadedForRef.current !== seriesId
    const applySeries = (data: any, continued: SeriesResume | null) => {
      setSeries(data)
      if (firstLoad) setSelectedSeason(openingSeason(data ?? {}, continued, seasonOfEpisode(data?.seasons ?? [], linkedEpisodeRef.current)))
      loadedForRef.current = seriesId
    }

    const hydrateFromCatalog = async () => {
      try { await loadCatalog() } catch { return false }
      const cached = getItemSnapshot(seriesId)
      if (!cached?.detail) return false
      if (!cancelled) applySeries({ ...cached.detail, seasons: offlineSeasons(cached) }, null)
      return true
    }

    const fetchSeries = async () => {
      if (!seriesId) return
      try {
        if (firstLoad) {
          setLoading(true)
          setLoadFailure(null)
        }
        if (isOffline && (await hydrateFromCatalog())) return
        const response = await api.get(`/tv/${seriesId}`)
        const continued = await refreshPlaybackState()
        if (!cancelled) applySeries(response.data, continued ?? null)
      } catch (err) {
        if (!firstLoad || (await hydrateFromCatalog()) || cancelled) return
        setLoadFailure(apiErrorStatus(err) === 404 ? 'notFound' : 'failed')
      } finally {
        if (firstLoad && !cancelled) setLoading(false)
      }
    }
    fetchSeries()
    return () => {
      cancelled = true
    }
  }, [seriesId, isOffline, reloadKey, refreshPlaybackState])

  // The running episode keeps the list it was started from
  const revalidate = useCallback(() => {
    if (!playerOpen) setReloadKey((key) => key + 1)
  }, [playerOpen])
  useRevalidateWhileVisible(revalidate, !isOffline)
  useLibraryJobEnd(series?.library_id, revalidate)

  const offlineArtwork = useOfflineItem(seriesId, (it) => it?.artwork)
  const downloadedFiles = useOfflineItem(seriesId, (it) => it?.files)
  const offlineStills = useOfflineItem(seriesId, (it) => it?.stills)
  const localPoster = useLocalArtwork(isOffline ? offlineArtwork?.poster : undefined)
  const localBackdrop = useLocalArtwork(isOffline ? offlineArtwork?.backdrop : undefined)

  const downloadedFileIds = useMemo(
    () => new Set((downloadedFiles ?? []).map((f) => f.mediaFileId)),
    [downloadedFiles],
  )
  const downloadedSeasons = useMemo(
    () =>
      new Set(
        (downloadedFiles ?? [])
          .map((f) => f.seasonNumber)
          .filter((n): n is number => n != null),
      ),
    [downloadedFiles],
  )

  const allSeasons: any[] = useMemo(() => series?.seasons || [], [series])
  const newestFirst = Boolean(series?.newest_first)

  // Offline, never land on or stay in a season with nothing downloaded
  useEffect(() => {
    if (!isOffline || downloadedSeasons.size === 0) return
    const seasons = allSeasons.filter((season) => downloadedSeasons.has(season.season_number))
    setSelectedSeason((prev) => (prev != null && downloadedSeasons.has(prev) ? prev : openingSeason({ seasons }, null) ?? prev))
  }, [isOffline, downloadedSeasons, allSeasons])

  // Links can also point into the series that is already open, and each one moves the page once
  const shownEpisodeRef = useRef<string | null>(null)
  useEffect(() => {
    if (!episodeId || loading || shownEpisodeRef.current === episodeId) return
    const row = document.getElementById(`episode-${episodeId}`)
    if (row) {
      shownEpisodeRef.current = episodeId
      row.scrollIntoView({ block: 'center' })
    } else {
      const season = seasonOfEpisode(allSeasons, episodeId)
      if (season != null) setSelectedSeason(season)
    }
  }, [episodeId, loading, allSeasons, selectedSeason])
  const downloadSeasonOptions: DownloadSeasonOption[] = useMemo(
    () =>
      allSeasons.map((season: any) => ({
        seasonNumber: season.season_number,
        label: season.title || seasonLabel(t, season.season_number, newestFirst),
        episodes: (season.episodes || [])
          .filter((episode: any) => episode.media_file_id)
          .map((episode: any) => ({
            mediaFileId: episode.media_file_id,
            episodeId: episode.id,
            episodeNumber: episode.episode_number,
            title: episode.title ?? undefined,
            durationSeconds: episode.duration_minutes ? episode.duration_minutes * 60 : undefined,
            stillUrl: episode.still_url ?? undefined,
            watched: fileStates[episode.media_file_id]?.watched ?? false,
            downloaded: downloadedFileIds.has(episode.media_file_id),
          })),
      })),
    [allSeasons, fileStates, downloadedFileIds, newestFirst, t],
  )
  const downloadAudioLanguages: string[] = useMemo(
    () =>
      Array.from(
        new Set(
          allSeasons
            .flatMap((season: any) => season.episodes || [])
            .flatMap((episode: any) => episode.audio_tracks || [])
            .map((track: any) => track.language)
            .filter(Boolean),
        ),
      ),
    [allSeasons],
  )
  const baseDownloadRequest: Omit<DownloadRequest, 'files'> | null = useMemo(
    () =>
      series
        ? {
            mediaId: seriesId,
            mediaType: series.media_type || 'tv_series',
            title: series.title,
            libraryId: series.library_id ?? undefined,
            certificationAge: typeof series.certification_age === 'number' ? series.certification_age : null,
            posterUrl: series.poster_url ?? null,
            backdropUrl: series.backdrop_url ?? null,
          }
        : null,
    [series, seriesId],
  )

  const multiSeason = allSeasons.length > 1
  const activeSeason = useMemo(
    () => allSeasons.find((s: any) => s.season_number === selectedSeason) || allSeasons[0],
    [allSeasons, selectedSeason],
  )
  const seasonDownloadRequest: DownloadRequest | null = useMemo(() => {
    if (!activeSeason || !baseDownloadRequest) return null
    const seasonEpisodes: any[] = activeSeason.episodes || []
    return {
      ...baseDownloadRequest,
      files: seasonEpisodes
        .filter((episode: any) => episode.media_file_id)
        .map((episode: any) => ({
          mediaFileId: episode.media_file_id,
          title: episode.title ?? undefined,
          episodeId: episode.id,
          seasonNumber: activeSeason.season_number,
          episodeNumber: episode.episode_number,
          durationSeconds: episode.duration_minutes ? episode.duration_minutes * 60 : undefined,
          stillUrl: episode.still_url ?? undefined,
        })),
    }
  }, [activeSeason, baseDownloadRequest])

  const handleSeasonSelect = useCallback((seasonNumber: number) => {
    setSelectedSeason(seasonNumber)
    setSeasonInfoOpen(false)
  }, [])

  const openingEpisode = useMemo(
    () => findEpisode(allSeasons, (episode: any) => !fileUnavailable(episode)),
    [allSeasons],
  )
  const playFromResume = useCallback(() => {
    const target = seriesResumeEpisode(resume)
    const episode =
      (target && findEpisode(allSeasons, (ep: any) => ep.id === target.episodeId)) || openingEpisode
    if (!episode) return
    setPlayerEpisode(episode)
    setPlayerOpen(true)
  }, [resume, allSeasons, openingEpisode])

  const toggleWatched = useCallback(
    async (watched: boolean, opts?: { seasonNumber?: number; episodeId?: string }) => {
      try {
        await setWatched(seriesId, watched, opts)
        await refreshPlaybackState()
      } catch {
        toast.error('watched.updateFailed')
      }
    },
    [seriesId, refreshPlaybackState, toast],
  )

  const seasonFileIds = useMemo(
    () =>
      ((activeSeason?.episodes || []) as any[])
        .filter((ep: any) => ep.media_file_id)
        .map((ep: any) => ep.media_file_id as string),
    [activeSeason],
  )
  const seasonWatched = seasonFileIds.length > 0 && seasonFileIds.every((id) => fileStates[id]?.watched)
  const allStates = Object.values(fileStates)
  const seriesWatched = allStates.length > 0 && allStates.every((s) => s.watched)

  if (loading) {
    return <EmptyState icon={<Spinner size="md" />}>{t('seriesDetail.loading')}</EmptyState>
  }

  if (loadFailure === 'failed') {
    return (
      <RetryAlert retryLabel={t('common.retry')} onRetry={() => setReloadKey((key) => key + 1)}>
        {t('seriesDetail.loadFailed')}
      </RetryAlert>
    )
  }

  if (!series) {
    return <EmptyState>{t('seriesDetail.notFound')}</EmptyState>
  }

  const watchedCount = Object.values(fileStates).filter((s) => s.watched).length
  const totalEpisodes = series.series?.total_episodes
  const credits = buildCredits(details, { series: true, languageName: (code) => languageNameIn(code, languageTag) })
  const rawSeasonTitle = (activeSeason?.title || '').trim()
  const seasonTitle =
    rawSeasonTitle && !/^(season|staffel|saison|stagione|temporada)\s*\d*$/i.test(rawSeasonTitle) ? rawSeasonTitle : null
  const seasonEpisodes: any[] = activeSeason?.episodes || []

  return (
    <div className="space-y-12 pb-24">
      <MediaDetailHero
        title={series.title}
        tagline={details?.tagline}
        overview={series.overview}
        posterUrl={isOffline ? localPoster : (posterSrc ?? null)}
        artShape={coverAspect(series)}
        onArtError={isOffline ? undefined : posterFailed}
        backdropUrl={isOffline ? localBackdrop : backdropSrc}
        meta={
          <>
            <DetailFacts>
              {series.release_date && <span>{releaseYear(series.release_date)}</span>}
              {(series.series?.total_seasons ?? 0) > 1 ? (
                <span>{countText(t, newestFirst ? 'years' : 'seasons', series.series.total_seasons)}</span>
              ) : null}
              {totalEpisodes ? <span>{countText(t, 'episodes', totalEpisodes)}</span> : null}
              {watchedCount > 0 && totalEpisodes ? (
                <span className="text-primary-300">
                  {t('seriesDetail.watchedOfTotal', { watched: String(watchedCount), total: String(totalEpisodes) })}
                </span>
              ) : null}
              <AgeRating age={series.certification_age} label={series.certification} />
              <RatingFact value={series.rating_average} />
            </DetailFacts>
            <GenreLinks genres={series.genres} libraryId={series.library_id} />
          </>
        }
      >
        <div ref={actionsRef} className="flex flex-wrap items-center gap-2">
          {!isOffline && openingEpisode && (
            <Button variant="primary" size="xl" className="mr-2" onClick={playFromResume}>
              <FiPlay />
              {t(seriesPlayLabelKey(resume))}
            </Button>
          )}
          {!isOffline && (
            <span className="hidden sm:contents">
              <AddToListButton
                mediaId={mediaId}
                open={listPickerOpen}
                onOpenChange={setListPickerOpen}
                fallbackAnchorRef={actionsRef}
              />
            </span>
          )}
          {!isOffline && allStates.length > 0 && (
            <span className="hidden sm:contents">
              <Button variant="ghost" size="xl" onClick={() => toggleWatched(!seriesWatched)}>
                {seriesWatched ? t('watched.markUnwatched') : t('watched.markWatched')}
              </Button>
            </span>
          )}
          {!isOffline && (
            <MoreMenu
              size="xl"
              narrowActions={[
                { label: t('addToList.add'), onSelect: () => setListPickerOpen(true) },
                ...(allStates.length > 0
                  ? [
                      {
                        label: seriesWatched ? t('watched.markUnwatched') : t('watched.markWatched'),
                        onSelect: () => void toggleWatched(!seriesWatched),
                      },
                    ]
                  : []),
              ]}
              actions={
                canManageContent(user, account)
                  ? [{ label: t('detailCommon.editMetadata'), onSelect: () => setSeriesEditOpen(true) }]
                  : []
              }
            />
          )}
        </div>
      </MediaDetailHero>

      {activeSeason && (
        <section className="space-y-4">
          {multiSeason && (
            <Tabs
              items={allSeasons.map((season: any) => ({
                id: String(season.season_number),
                label: seasonLabel(t, season.season_number, newestFirst),
                disabled: isOffline && !downloadedSeasons.has(season.season_number),
              }))}
              active={String(activeSeason.season_number)}
              onChange={(id) => handleSeasonSelect(Number(id))}
            />
          )}
          {seasonTitle && <SectionHeading>{seasonTitle}</SectionHeading>}
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
            <div className="flex flex-wrap items-center gap-x-1">
              <p className="caption">{countText(t, 'episodes', seasonEpisodes.length)}</p>
              {activeSeason.overview && (
                <Button
                  variant="ghost"
                  size="sm"
                  aria-expanded={seasonInfoOpen}
                  onClick={() => setSeasonInfoOpen((open) => !open)}
                >
                  {t('seriesDetail.aboutSeason')}
                  <FiChevronDown className={seasonInfoOpen ? 'rotate-180 transition-transform' : 'transition-transform'} />
                </Button>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {!isOffline && seasonFileIds.length > 0 && (
                <Button
                  variant="ghost"
                  className="-ml-4 sm:ml-0"
                  onClick={() => toggleWatched(!seasonWatched, { seasonNumber: activeSeason.season_number })}
                >
                  {seasonWatched ? t('watched.markSeasonUnwatched') : t('watched.markSeasonWatched')}
                </Button>
              )}
              <DownloadButton request={seasonDownloadRequest} onRequestOptions={() => setDownloadOptionsOpen(true)} size="md" />
            </div>
          </div>
          {seasonInfoOpen && activeSeason.overview && <p className="body-secondary max-w-prose">{activeSeason.overview}</p>}
          {seasonEpisodes.length > 0 ? (
            <ul className="divide-y divide-line-subtle">
              {seasonEpisodes.map((episode: any) => (
                <EpisodeRow
                  key={episode.id}
                  episode={episode}
                  state={episode.media_file_id ? fileStates[episode.media_file_id] : undefined}
                  available={!isOffline || downloadedFileIds.has(episode.media_file_id)}
                  downloaded={downloadedFileIds.has(episode.media_file_id)}
                  localStillPath={isOffline ? offlineStills?.[episode.media_file_id] : undefined}
                  isOffline={isOffline}
                  canEdit={!isOffline && canManageContent(user, account)}
                  onEdit={() => setEpisodeEditId(episode.id)}
                  onToggleWatched={
                    !isOffline && episode.media_file_id
                      ? () =>
                          toggleWatched(!fileStates[episode.media_file_id]?.watched, {
                            episodeId: episode.id,
                          })
                      : undefined
                  }
                  onPlay={() => {
                    setPlayerEpisode({
                      ...episode,
                      season_number: episode.season_number ?? activeSeason?.season_number,
                    })
                    setPlayerOpen(true)
                  }}
                />
              ))}
            </ul>
          ) : (
            <p className="body-secondary">{t('seriesDetail.noEpisodes')}</p>
          )}
        </section>
      )}

      <Credits rows={credits} />
      <CastRail cast={cast} />

      {!isOffline && <ExtrasRail mediaId={mediaId} title={series.title} backdropUrl={series.backdrop_url} posterUrl={series.poster_url} updatedAt={series.updated_at} />}

      {!isOffline && <RelatedMediaRow mediaId={mediaId} />}

      <VideoPlayerModal
        open={playerOpen && Boolean(playerEpisode?.media_file_id)}
        onClose={() => {
          setPlayerOpen(false)
          setPlayerEpisode(null)
        }}
        onPlaybackEnd={async () => {
          await refreshPlaybackState()
        }}
        title={
          formatEpisodeTitle(
            series?.title || '',
            playerEpisode?.season_number,
            playerEpisode?.episode_number,
            playerEpisode?.title,
          ) || t('common.playback')
        }
        seriesTitle={series?.title}
        seriesMediaId={series?.id}
        posterUrl={series?.poster_url ?? undefined}
        mediaFileId={playerEpisode?.media_file_id ?? undefined}
      />

      {seriesId && episodeEditId && (
        <EpisodeMetadataModal
          open={Boolean(episodeEditId)}
          onClose={() => setEpisodeEditId(null)}
          mediaId={seriesId}
          episodeId={episodeEditId}
          onUpdated={() => {
            if (seriesId) {
              api.get(`/tv/${seriesId}`).then((response) => setSeries(response.data)).catch(() => {})
            }
          }}
        />
      )}
      {seriesId && (
        <MediaMetadataModal
          open={seriesEditOpen}
          onClose={() => setSeriesEditOpen(false)}
          mediaId={seriesId}
          mediaType="tv_series"
          onUpdated={() => {
            api.get(`/tv/${seriesId}`).then((response) => setSeries(response.data)).catch(() => {})
          }}
        />
      )}
      <DownloadOptionsModal
        open={downloadOptionsOpen}
        onClose={() => setDownloadOptionsOpen(false)}
        kind="series"
        title={series.title}
        audioLanguages={downloadAudioLanguages}
        defaultAudioLang={preferredAudio || localeToIso6392B(languageTag)}
        seasons={downloadSeasonOptions}
        initialSeason={selectedSeason}
        onConfirm={({ maxHeight, audioLang, files }) => {
          if (!baseDownloadRequest) return
          enqueueDownload({ ...baseDownloadRequest, files, maxHeight, audioLang }).catch((err) => {
            toast.error('offline.enqueueFailed', { error: err instanceof Error ? err.message : String(err) })
          })
        }}
      />
    </div>
  )
}
