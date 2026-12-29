// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Detail page for every video title that is not a series, movies and documentaries alike
'use client'

import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react'
import dynamic from 'next/dynamic'
import { api } from '@/lib/api'
import { apiErrorStatus } from '@/lib/apiError'
import { useAssetSrc } from '@/lib/useAssetSrc'
import { releaseYear } from '@/lib/format'
import { useAuth } from '@/contexts/AuthContext'
import { canManageContent } from '@/lib/contentAccess'
import { useTranslation } from '@/lib/i18n'
import { useToast } from '@/lib/useToast'
import MediaDetailHero from '@/components/media/MediaDetailHero'
import MediaMetadataModal from '@/components/admin/MediaMetadataModal'
import AddToListButton from '@/components/media/AddToListButton'
import Credits from '@/components/media/Credits'
import CastRail from '@/components/media/CastRail'
import { DetailFacts, RatingFact, TimeLeftFact } from '@/components/media/DetailFacts'
import RelatedMediaRow from '@/components/media/RelatedMediaRow'
import ExtrasRail from '@/components/media/ExtrasRail'
import AgeRating from '@/components/media/AgeRating'
import GenreLinks from '@/components/media/GenreLinks'
import DownloadButton from '@/components/offline/DownloadButton'
import DownloadOptionsModal from '@/components/offline/DownloadOptionsModal'
import { useOffline } from '@/lib/offline/OfflineProvider'
import { getItemSnapshot, loadCatalog } from '@/lib/offline/catalog'
import { useLocalArtwork, useOfflineItem } from '@/lib/offline/useOfflineItem'
import { enqueueDownload } from '@/lib/offline/downloadManager'
import { mediaDownloadRequest } from '@/lib/musicTracks'
import { anyFileUnavailable, mediaParts, partsRuntimeSeconds } from '@/lib/mediaFiles'
import { summarizePartsPlayback } from '@/lib/partTimeline'
import { buildCredits } from '@/lib/credits'
import { languageNameIn } from '@/lib/languageNames'
import { useLibraryJobEnd } from '@/lib/useLibraryJobs'
import { useMediaExtended } from '@/lib/useMediaExtended'
import { useRevalidateWhileVisible } from '@/lib/useRevalidateWhileVisible'
import {
  audioTrackLabel,
  localeToIso6392B,
  normalizeLanguage,
  renderableSubtitles,
  subtitleTrackLabel,
} from '@/lib/trackLabels'
import { useMediaFileTracks } from '@/lib/mediaFileTracks'
import { usePlaybackPreferences } from '@/lib/usePlaybackPreferences'
import { FiPlay } from 'react-icons/fi'
import { setWatched } from '@/lib/watched'
import { Alert, RetryAlert } from '@/components/ui/Alert'
import { Button } from '@/components/ui/Button'
import { MoreMenu } from '@/components/ui/MoreMenu'
import { Select } from '@/components/ui/Input'
import { EmptyState } from '@/components/ui/EmptyState'

const VideoPlayerModal = dynamic(() => import('@/components/player/VideoPlayerModal'), { ssr: false })

interface VideoDetailPageProps {
  mediaId: string
  notFoundKey: string
}

export default function VideoDetailPage({ mediaId, notFoundKey }: VideoDetailPageProps) {
  const { user, account } = useAuth()
  const { isOffline } = useOffline()
  const { t, languageTag } = useTranslation()
  const toast = useToast()
  const [media, setMedia] = useState<any>(null)
  const [downloadOptionsOpen, setDownloadOptionsOpen] = useState(false)
  const [loading, setLoading] = useState(true)
  const [failed, setFailed] = useState(false)
  const [mediaFileId, setMediaFileId] = useState<string | null>(null)
  const { audioTracks, subtitleTracks, defaults } = useMediaFileTracks(mediaFileId)
  const { preferredAudio } = usePlaybackPreferences()
  const [selectedAudio, setSelectedAudio] = useState<string | null>(null)
  const [selectedSubtitle, setSelectedSubtitle] = useState<string>('')
  const [playerOpen, setPlayerOpen] = useState(false)
  const [editOpen, setEditOpen] = useState(false)
  const [playbackState, setPlaybackState] = useState<{
    watched: boolean
    progress_percent?: number
    remainingSeconds?: number
  } | null>(null)
  const { src: posterSrc, onError: posterFailed } = useAssetSrc(media?.poster_url, media?.updated_at, 480)
  const { src: backdropSrc } = useAssetSrc(media?.backdrop_url, media?.updated_at, 1920)
  const { details, cast } = useMediaExtended(mediaId, !isOffline)
  const audioId = useId()
  const actionsRef = useRef<HTMLDivElement>(null)
  const [listPickerOpen, setListPickerOpen] = useState(false)
  const subtitleId = useId()
  const parts = useMemo(() => mediaParts(media), [media])
  const applyMedia = useCallback((data: any) => {
    setMedia(data)
    const found = mediaParts(data)
    if (found.length > 0) setMediaFileId((current) => (found.some((part) => part.id === current) ? current : found[0].id))
  }, [])

  const hydrateFromCatalog = useCallback(async () => {
    try { await loadCatalog() } catch { return false }
    const cached = getItemSnapshot(mediaId)
    if (cached?.detail) {
      applyMedia(cached.detail)
      return true
    }
    return false
  }, [mediaId, applyMedia])

  const loadedForRef = useRef<string | null>(null)

  // Only a first load reports loading, since that state unmounts the page with an open metadata dialog on it
  const fetchMedia = useCallback(async () => {
    const firstLoad = loadedForRef.current !== mediaId
    try {
      if (firstLoad) {
        setLoading(true)
        setFailed(false)
      }
      if (isOffline && (await hydrateFromCatalog())) {
        loadedForRef.current = mediaId
        return
      }
      const response = await api.get(`/media/${mediaId}`)
      applyMedia(response.data)
      loadedForRef.current = mediaId
    } catch (err) {
      if (!firstLoad) return
      // Only a 404 means the title is gone, anything else is worth another try
      if (await hydrateFromCatalog()) loadedForRef.current = mediaId
      else setFailed(apiErrorStatus(err) !== 404)
    } finally {
      if (firstLoad) setLoading(false)
    }
  }, [mediaId, isOffline, applyMedia, hydrateFromCatalog])

  useEffect(() => {
    if (mediaId) {
      fetchMedia()
    }
  }, [mediaId, fetchMedia])

  // The running film keeps the parts it started with
  const revalidate = useCallback(() => {
    if (!playerOpen) void fetchMedia()
  }, [playerOpen, fetchMedia])
  useRevalidateWhileVisible(revalidate, !isOffline)
  useLibraryJobEnd(media?.library_id, revalidate)

  const refreshPlaybackState = useCallback(async () => {
    if (!mediaId || parts.length === 0) return
    try {
      const { data } = await api.get(`/playback/media/${mediaId}`)
      const summary = summarizePartsPlayback(parts, Array.isArray(data) ? data : [])
      if (!summary) return
      setPlaybackState({
        watched: summary.watched,
        progress_percent: summary.progress_percent,
        remainingSeconds: summary.remainingSeconds,
      })
      setMediaFileId(summary.resumeFileId)
    } catch {
      setPlaybackState(null)
    }
  }, [mediaId, parts])

  const toggleWatched = useCallback(async () => {
    try {
      await setWatched(mediaId, !playbackState?.watched)
      await refreshPlaybackState()
    } catch {
      toast.error('watched.updateFailed')
    }
  }, [mediaId, playbackState?.watched, refreshPlaybackState, toast])

  useEffect(() => {
    refreshPlaybackState()
  }, [refreshPlaybackState])

  useEffect(() => {
    if (audioTracks.length === 0) return
    setSelectedAudio(defaults.audioLanguage || null)
  }, [audioTracks, defaults.audioLanguage])

  const pageDefaults = useMemo(
    () => ({
      audioLanguage: selectedAudio ?? defaults.audioLanguage,
      subtitleLanguage: selectedSubtitle,
      subtitleForced: selectedSubtitle === defaults.subtitleLanguage ? defaults.subtitleForced : false,
    }),
    [selectedAudio, selectedSubtitle, defaults],
  )

  const showableSubtitles = useMemo(() => renderableSubtitles(subtitleTracks), [subtitleTracks])
  const subtitleOptions = useMemo(() => {
    const seen = new Set<string>()
    const options: { language: string; index: number }[] = []
    showableSubtitles.forEach((track, index) => {
      const key = normalizeLanguage(track.language)
      if (!key || seen.has(key)) return
      seen.add(key)
      options.push({ language: track.language as string, index })
    })
    return options
  }, [showableSubtitles])

  useEffect(() => {
    setSelectedSubtitle(defaults.subtitleLanguage)
  }, [showableSubtitles, defaults.subtitleLanguage])

  const offlineArtwork = useOfflineItem(mediaId, (it) => it?.artwork)
  const downloadedFiles = useOfflineItem(mediaId, (it) => it?.files)
  const localPoster = useLocalArtwork(isOffline ? offlineArtwork?.poster : undefined)
  const localBackdrop = useLocalArtwork(isOffline ? offlineArtwork?.backdrop : undefined)
  const offlinePlayable =
    !isOffline || (downloadedFiles ?? []).some((f) => f.mediaFileId === mediaFileId && f.localPath)
  const unavailable = !isOffline && anyFileUnavailable(media?.files)

  if (loading) {
    return (
      <div className="p-8">
        <EmptyState>{t('common.loading')}</EmptyState>
      </div>
    )
  }

  if (!media && failed) {
    return (
      <div className="p-8">
        <RetryAlert retryLabel={t('common.retry')} onRetry={() => void fetchMedia()}>
          {t('detailCommon.loadFailed')}
        </RetryAlert>
      </div>
    )
  }

  if (!media) {
    return (
      <div className="p-8">
        <EmptyState>{t(notFoundKey)}</EmptyState>
      </div>
    )
  }

  const fileRequest = mediaDownloadRequest(mediaId, media, media.files ?? [])
  const downloadRequest = fileRequest && {
    ...fileRequest,
    certificationAge: typeof media.certification_age === 'number' ? media.certification_age : null,
  }
  const partsSeconds = partsRuntimeSeconds(parts)
  const runtimeSeconds = partsSeconds > 0 ? partsSeconds : (media.duration_minutes ?? 0) * 60
  const resuming = Boolean(playbackState && !playbackState.watched && (playbackState.progress_percent ?? 0) > 0)
  const credits = buildCredits(details, { series: false, languageName: (code) => languageNameIn(code, languageTag) })
  const showTrackChoice = Boolean(mediaFileId) && (audioTracks.length > 1 || subtitleOptions.length > 0)

  const trackChoice = showTrackChoice ? (
    <div className="space-y-3 lg:pt-1">
      <div className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-4 gap-y-3">
        {audioTracks.length > 1 && (
          <>
            <label htmlFor={audioId} className="caption">
              {t('common.audioLanguage')}
            </label>
            <Select id={audioId} value={selectedAudio ?? ''} onChange={(e) => setSelectedAudio(e.target.value || null)}>
              {Array.from(new Set(audioTracks.map((t) => t.language).filter(Boolean))).map((lang) => {
                const idx = audioTracks.findIndex((t) => t.language === lang)
                return (
                  <option key={lang} value={lang as string}>
                    {audioTrackLabel(idx, undefined, audioTracks[idx], t)}
                  </option>
                )
              })}
            </Select>
          </>
        )}
        {subtitleOptions.length > 0 && (
          <>
            <label htmlFor={subtitleId} className="caption">
              {t('common.subtitles')}
            </label>
            <Select id={subtitleId} value={selectedSubtitle} onChange={(e) => setSelectedSubtitle(e.target.value)}>
              <option value="">{t('player.subtitlesOff')}</option>
              {subtitleOptions.map(({ language, index }) => (
                <option key={language} value={language}>
                  {subtitleTrackLabel(index, undefined, showableSubtitles[index], t)}
                </option>
              ))}
            </Select>
          </>
        )}
      </div>
    </div>
  ) : null

  return (
    <div className="space-y-12 pb-24">
      <MediaDetailHero
        title={media.title}
        tagline={details?.tagline}
        overview={media.overview}
        posterUrl={isOffline ? localPoster : posterSrc}
        onArtError={isOffline ? undefined : posterFailed}
        backdropUrl={isOffline ? localBackdrop : backdropSrc}
        aside={trackChoice}
        meta={
          <>
            <DetailFacts>
              {media.release_date && <span>{releaseYear(media.release_date)}</span>}
              {runtimeSeconds > 0 && <span>{t('detailCommon.minutes', { count: String(Math.round(runtimeSeconds / 60)) })}</span>}
              <TimeLeftFact
                runtimeSeconds={runtimeSeconds}
                remainingSeconds={playbackState?.remainingSeconds}
                progressPercent={playbackState?.progress_percent}
                watched={playbackState?.watched}
              />
              <AgeRating age={media.certification_age} label={media.certification} />
              <RatingFact value={media.rating_average} />
            </DetailFacts>
            <GenreLinks genres={media.genres} libraryId={media.library_id} />
          </>
        }
      >
        {unavailable && <Alert tone="warning" className="mb-4 max-w-xl">{t('detailCommon.filesMissing')}</Alert>}
        <div ref={actionsRef} className="flex flex-wrap items-center gap-2">
          {mediaFileId && offlinePlayable && !unavailable && (
            <Button variant="primary" size="xl" className="mr-2" onClick={() => setPlayerOpen(true)}>
              <FiPlay />
              {resuming ? t('detailCommon.resume') : playbackState?.watched ? t('detailCommon.replay') : t('common.play')}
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
          {!isOffline && mediaFileId && (
            <span className="hidden sm:contents">
              <Button variant="ghost" size="xl" onClick={toggleWatched}>
                {playbackState?.watched ? t('watched.markUnwatched') : t('watched.markWatched')}
              </Button>
            </span>
          )}
          <DownloadButton request={downloadRequest} onRequestOptions={() => setDownloadOptionsOpen(true)} size="xl" />
          {!isOffline && (
            <MoreMenu
              size="xl"
              narrowActions={[
                { label: t('addToList.add'), onSelect: () => setListPickerOpen(true) },
                ...(mediaFileId
                  ? [
                      {
                        label: playbackState?.watched ? t('watched.markUnwatched') : t('watched.markWatched'),
                        onSelect: () => void toggleWatched(),
                      },
                    ]
                  : []),
              ]}
              actions={
                canManageContent(user, account)
                  ? [{ label: t('detailCommon.editMetadata'), onSelect: () => setEditOpen(true) }]
                  : []
              }
            />
          )}
        </div>
      </MediaDetailHero>

      <Credits rows={credits} />
      <CastRail cast={cast} />

      {!isOffline && <ExtrasRail mediaId={mediaId} title={media.title} backdropUrl={media.backdrop_url} posterUrl={media.poster_url} updatedAt={media.updated_at} />}

      {!isOffline && <RelatedMediaRow mediaId={mediaId} />}

      <VideoPlayerModal
        open={playerOpen && Boolean(mediaFileId)}
        onClose={() => setPlayerOpen(false)}
        onPlaybackEnd={refreshPlaybackState}
        title={media.title}
        posterUrl={media.poster_url ?? undefined}
        mediaFileId={mediaFileId ?? undefined}
        parts={parts}
        trackDefaults={pageDefaults}
      />
      <MediaMetadataModal
        open={editOpen}
        onClose={() => setEditOpen(false)}
        mediaId={media.id}
        mediaType={media.media_type}
        onUpdated={fetchMedia}
      />
      <DownloadOptionsModal
        open={downloadOptionsOpen}
        onClose={() => setDownloadOptionsOpen(false)}
        kind="movie"
        title={media.title}
        audioLanguages={audioTracks
          .map((track) => track.language)
          .filter((language): language is string => Boolean(language))}
        defaultAudioLang={defaults.audioLanguage || preferredAudio || localeToIso6392B(languageTag)}
        fileDefaultAudioLang={audioTracks.find((t) => t.default_track)?.language ?? null}
        movieFiles={downloadRequest?.files ?? null}
        onConfirm={({ maxHeight, audioLang, files }) => {
          if (!downloadRequest) return
          enqueueDownload({ ...downloadRequest, files, maxHeight, audioLang }).catch((err) => {
            toast.error('offline.enqueueFailed', { error: err instanceof Error ? err.message : String(err) })
          })
        }}
      />
    </div>
  )
}
