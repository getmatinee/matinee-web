// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Loads an album-shaped record for the music album and audiobook pages, online or offline, and keeps its per-file playback state fresh

'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { api } from '@/lib/api'
import { apiErrorStatus } from '@/lib/apiError'
import { allFilesUnavailable, fileUnavailable } from '@/lib/mediaFiles'
import { useAssetSrc } from '@/lib/useAssetSrc'
import { useMusicPlayer } from '@/contexts/MusicPlayerContext'
import { useOffline } from '@/lib/offline/OfflineProvider'
import { getItemSnapshot, loadCatalog } from '@/lib/offline/catalog'
import { useLocalArtwork, useOfflineItem } from '@/lib/offline/useOfflineItem'

interface FilePlaybackState {
  watched: boolean
  current_time_seconds?: number
  progress_percent?: number
}

export interface AlbumDetail {
  album: any
  loading: boolean
  failed: boolean
  refetch: () => Promise<void>
  coverUrl: string | null | undefined
  coverFailed: () => void
  backdropUrl: string | undefined
  fileStates: Record<string, FilePlaybackState>
  refreshPlaybackState: () => Promise<void>
  trackPlayable: (fileId: string) => boolean
  trackUnavailable: (fileId: string) => boolean
  albumUnavailable: boolean
}

export function useAlbumDetail(mediaId: string): AlbumDetail {
  const { isOffline } = useOffline()
  const { currentTrack, isPlaying, onTrackFinished } = useMusicPlayer()
  const [album, setAlbum] = useState<any>(null)
  const [loading, setLoading] = useState(true)
  const [failed, setFailed] = useState(false)
  const [fileStates, setFileStates] = useState<Record<string, FilePlaybackState>>({})
  const { src: coverSrc, onError: coverFailed } = useAssetSrc(album?.poster_url, album?.updated_at, 480)
  const { src: backdropSrc } = useAssetSrc(album?.backdrop_url, album?.updated_at, 1920)

  const refreshPlaybackState = useCallback(async () => {
    try {
      const { data } = await api.get(`/playback/media/${mediaId}`, { noCache: true })
      const map: Record<string, FilePlaybackState> = {}
      ;(Array.isArray(data) ? data : []).forEach((s: any) => {
        map[s.media_file_id] = {
          watched: s.watched,
          current_time_seconds: s.current_time_seconds,
          progress_percent: s.progress_percent,
        }
      })
      setFileStates(map)
    } catch {
      setFileStates({})
    }
  }, [mediaId])

  useEffect(() => {
    if (!mediaId || isOffline) return
    void refreshPlaybackState()
  }, [mediaId, isOffline, refreshPlaybackState])

  useEffect(() => {
    if (!mediaId || isOffline) return
    const timer = setTimeout(() => void refreshPlaybackState(), 800)
    return () => clearTimeout(timer)
  }, [mediaId, isOffline, isPlaying, currentTrack?.mediaFileId, refreshPlaybackState])

  useEffect(
    () =>
      onTrackFinished((fileId) => {
        setFileStates((prev) =>
          prev[fileId]?.watched ? prev : { ...prev, [fileId]: { ...prev[fileId], watched: true } },
        )
      }),
    [onTrackFinished],
  )

  const hydrateFromCatalog = useCallback(async () => {
    try { await loadCatalog() } catch { return false }
    const cached = getItemSnapshot(mediaId)
    if (cached?.detail) {
      setAlbum(cached.detail)
      return true
    }
    return false
  }, [mediaId])

  const loadedForRef = useRef<string | null>(null)

  // Only a first load reports loading, since the pages replace their track list while it is set and refreshes run on every network flip
  const refetch = useCallback(async () => {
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
      setAlbum(response.data)
      loadedForRef.current = mediaId
    } catch (err) {
      if (await hydrateFromCatalog()) loadedForRef.current = mediaId
      else if (firstLoad) setFailed(apiErrorStatus(err) !== 404)
    } finally {
      if (firstLoad) setLoading(false)
    }
  }, [mediaId, isOffline, hydrateFromCatalog])

  useEffect(() => {
    if (mediaId) {
      void refetch()
    }
  }, [mediaId, refetch])

  // Artwork alone, so download-progress ticks do not re-render
  const offlineArtwork = useOfflineItem(mediaId, (it) => it?.artwork)
  const downloadedFiles = useOfflineItem(mediaId, (it) => it?.files)
  const localCover = useLocalArtwork(isOffline ? offlineArtwork?.poster : undefined)
  const downloadedTrackIds = new Set(
    (downloadedFiles ?? []).filter((f) => f.localPath).map((f) => f.mediaFileId),
  )
  const albumFiles = (album?.files ?? []) as { id: string; missing_since?: string | null }[]
  const missingTrackIds = new Set(albumFiles.filter(fileUnavailable).map((file) => file.id))

  return {
    album,
    loading,
    failed,
    refetch,
    coverUrl: isOffline ? localCover : coverSrc,
    coverFailed,
    backdropUrl: isOffline ? undefined : backdropSrc,
    fileStates,
    refreshPlaybackState,
    trackPlayable: (fileId: string) =>
      isOffline ? downloadedTrackIds.has(fileId) : !missingTrackIds.has(fileId),
    trackUnavailable: (fileId: string) => !isOffline && missingTrackIds.has(fileId),
    albumUnavailable: !isOffline && allFilesUnavailable(albumFiles),
  }
}
