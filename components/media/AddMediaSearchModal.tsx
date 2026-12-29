// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Search modal for adding media to a watchlist or tracks and albums to a music playlist

'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { FiCheck, FiChevronDown, FiChevronRight, FiPlus } from 'react-icons/fi'
import { SearchBox } from '@/components/ui/SearchBox'
import MediaCover from '@/components/media/MediaCover'
import { Dialog } from '@/components/ui/Dialog'
import { Button, IconButton } from '@/components/ui/Button'
import { RetryAlert } from '@/components/ui/Alert'
import TrackRow from '@/components/media/TrackRow'
import { api } from '@/lib/api'
import { formatDuration } from '@/lib/format'
import { mediaTypeLabelKey } from '@/lib/mediaTypes'
import { EMPTY_SEARCH, hasMoreSearchResults, searchLibrary, type SearchTitle } from '@/lib/search'
import { sortAlbumFiles } from '@/lib/albumFiles'
import { useTranslation } from '@/lib/i18n'
import { useToast } from '@/lib/useToast'
import { useDebouncedSearch } from '@/lib/useDebouncedSearch'

const SEARCH_MIN_CHARS = 1
const SEARCH_DEBOUNCE_MS = 300
const SEARCH_LIMIT = 30

interface AlbumTrack {
  id: string
  title: string
  track_number?: number
  disc_number?: number
  duration_seconds?: number
}

// Watchlists take video only, since music has its own playlists and audiobooks stand alone
const MODE_TYPES: Record<'list' | 'playlist', string[]> = {
  list: ['movie', 'tv_series', 'documentary', 'documentary_series'],
  playlist: ['music'],
}

interface AddMediaSearchModalProps {
  open: boolean
  onClose: () => void
  mode: 'list' | 'playlist'
  targetId: string
  targetName: string
  existingMediaIds?: string[]
  existingTrackIds?: string[]
  onAdded: () => void
}

export default function AddMediaSearchModal({
  open,
  onClose,
  mode,
  targetId,
  targetName,
  existingMediaIds,
  existingTrackIds,
  onAdded,
}: AddMediaSearchModalProps) {
  const { t } = useTranslation()
  const toast = useToast()
  const [query, setQuery] = useState('')
  const { results, loading: searching, searched, failed, retry } = useDebouncedSearch(open ? query : '', {
    search: (term) => searchLibrary(term, { limit: SEARCH_LIMIT, types: MODE_TYPES[mode], groups: mode === 'playlist' ? ['media', 'tracks'] : ['media'] }),
    empty: EMPTY_SEARCH,
    minChars: SEARCH_MIN_CHARS,
    debounceMs: SEARCH_DEBOUNCE_MS,
  })

  const [addedMedia, setAddedMedia] = useState<Set<string>>(new Set())
  const [addingMediaId, setAddingMediaId] = useState<string | null>(null)

  const [expandedAlbumId, setExpandedAlbumId] = useState<string | null>(null)
  const [albumTracks, setAlbumTracks] = useState<Record<string, AlbumTrack[]>>({})
  const [loadingAlbumId, setLoadingAlbumId] = useState<string | null>(null)
  const [addedTracks, setAddedTracks] = useState<Set<string>>(new Set())
  const addedTracksRef = useRef(new Set<string>())
  const pendingTracksRef = useRef(new Map<string, Promise<boolean>>())
  const [addingTrackId, setAddingTrackId] = useState<string | null>(null)
  const [addingAllAlbumId, setAddingAllAlbumId] = useState<string | null>(null)

  useEffect(() => {
    if (!open) return
    setQuery('')
    setAddedMedia(new Set(existingMediaIds || []))
    setAddingMediaId(null)
    setExpandedAlbumId(null)
    setAlbumTracks({})
    setLoadingAlbumId(null)
    addedTracksRef.current = new Set(existingTrackIds || [])
    setAddedTracks(addedTracksRef.current)
    setAddingTrackId(null)
    setAddingAllAlbumId(null)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])

  useEffect(() => {
    if (!open || mode !== 'playlist') return
    for (const id of existingTrackIds || []) addedTracksRef.current.add(id)
    setAddedTracks(new Set(addedTracksRef.current))
  }, [open, mode, existingTrackIds])

  useEffect(() => {
    if (!open || mode !== 'list') return
    setAddedMedia((prev) => {
      const next = new Set(prev)
      for (const id of existingMediaIds || []) next.add(id)
      return next
    })
  }, [open, mode, existingMediaIds])

  const visibleResults = useMemo(
    () => results.media.filter((r) => MODE_TYPES[mode].includes(r.media_type)),
    [mode, results],
  )

  const addToList = async (mediaId: string) => {
    setAddingMediaId(mediaId)
    try {
      await api.post(`/lists/${targetId}/items`, { media_id: mediaId })
      setAddedMedia((prev) => new Set(prev).add(mediaId))
      onAdded()
    } catch {
      toast.error('addMedia.addFailed')
    } finally {
      setAddingMediaId(null)
    }
  }

  const loadAlbumTracks = useCallback(
    async (albumId: string): Promise<AlbumTrack[] | null> => {
      if (albumTracks[albumId]) return albumTracks[albumId]
      setLoadingAlbumId(albumId)
      try {
        const { data } = await api.get(`/media/${albumId}`)
        const files = sortAlbumFiles<AlbumTrack>(data.files)
        setAlbumTracks((prev) => ({ ...prev, [albumId]: files }))
        return files
      } catch {
        toast.error('addMedia.addFailed')
        return null
      } finally {
        setLoadingAlbumId(null)
      }
    },
    [albumTracks, toast],
  )

  const toggleAlbum = async (albumId: string) => {
    if (expandedAlbumId === albumId) {
      setExpandedAlbumId(null)
      return
    }
    setExpandedAlbumId(albumId)
    await loadAlbumTracks(albumId)
  }

  const postTrack = (fileId: string): Promise<boolean> => {
    if (addedTracksRef.current.has(fileId)) return Promise.resolve(true)
    const pending = pendingTracksRef.current.get(fileId)
    if (pending) return pending
    const request = api.post(`/playlists/${targetId}/tracks`, { media_file_id: fileId })
      .then(() => {
        addedTracksRef.current.add(fileId)
        setAddedTracks(new Set(addedTracksRef.current))
        return true
      })
      .catch(() => false)
      .finally(() => { pendingTracksRef.current.delete(fileId) })
    pendingTracksRef.current.set(fileId, request)
    return request
  }

  const addTrack = async (fileId: string) => {
    setAddingTrackId(fileId)
    const ok = await postTrack(fileId)
    setAddingTrackId(null)
    if (ok) {
      onAdded()
    } else {
      toast.error('addMedia.addFailed')
    }
  }

  const addAllTracks = async (albumId: string) => {
    setAddingAllAlbumId(albumId)
    try {
      const files = await loadAlbumTracks(albumId)
      if (!files) return
      let addedAny = false
      let failed = false
      for (const file of files) {
        if (addedTracksRef.current.has(file.id)) continue
        const ok = await postTrack(file.id)
        if (ok) {
          addedAny = true
        } else {
          failed = true
          break
        }
      }
      if (failed) toast.error('addMedia.addFailed')
      if (addedAny) onAdded()
    } finally {
      setAddingAllAlbumId(null)
    }
  }

  const renderTypeAndYear = (item: SearchTitle) => {
    const year = item.release_date ? item.release_date.slice(0, 4) : ''
    const typeLabel = t(mediaTypeLabelKey(item.media_type))
    return [typeLabel, year].filter(Boolean).join(', ')
  }

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={t('addMedia.title', { name: targetName })}
      size="lg"
    >
      <div className="space-y-4">
        <SearchBox
          name="q"
          autoFocus
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          clearLabel={t('common.clear')}
          onClear={() => setQuery('')}
          placeholder={t('addMedia.searchPlaceholder')}
          aria-label={t('addMedia.searchPlaceholder')}
        />

        {searching ? (
          <p className="body-secondary px-1 py-4">{t('search.searching')}</p>
        ) : query.trim().length < SEARCH_MIN_CHARS ? (
          <p className="body-secondary px-1 py-4">{t('addMedia.prompt')}</p>
        ) : failed ? (
          <RetryAlert retryLabel={t('common.retry')} onRetry={retry}>{t('search.loadFailed')}</RetryAlert>
        ) : searched && visibleResults.length === 0 && results.tracks.length === 0 ? (
          <p className="body-secondary px-1 py-4">
            {t('search.noResults', { query: query.trim() })}
          </p>
        ) : (
          <>
          {hasMoreSearchResults(results) && <p className="body-secondary" role="status">{t('search.limitedResults')}</p>}
          <ul className="-mx-3 divide-y divide-line-subtle sm:-mx-4">
            {visibleResults.map((item) => {
              const isAlbum = mode === 'playlist'
              const expanded = isAlbum && expandedAlbumId === item.id
              const tracks = albumTracks[item.id]
              const added = addedMedia.has(item.id)
              return (
                <li key={item.id}>
                  <div
                    className={`flex items-center gap-3 px-3 sm:px-4 py-2.5 ${
                      isAlbum ? 'cursor-pointer hover:bg-fill-2 transition-colors' : ''
                    }`}
                    onClick={isAlbum ? () => toggleAlbum(item.id) : undefined}
                  >
                    {isAlbum && (
                      <span className="text-ink-40 shrink-0">
                        {expanded ? <FiChevronDown /> : <FiChevronRight />}
                      </span>
                    )}
                    <MediaCover
                      src={item.poster_url}
                      alt={item.title}
                      aspect={item.media_type === 'music' ? 'square' : 'poster'}
                      width={40}
                      height={item.media_type === 'music' ? 40 : 60}
                      thumbWidth={240}
                      className="shrink-0 rounded-control"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-semibold truncate">{item.title}</div>
                      <div className="caption truncate">{renderTypeAndYear(item)}</div>
                    </div>
                    {mode === 'list' ? (
                      added ? (
                        <span
                          className="body-secondary flex shrink-0 items-center gap-1.5 px-3"
                          aria-label={t('addMedia.added')}
                        >
                          <FiCheck className="text-primary-300" />
                          {t('addMedia.added')}
                        </span>
                      ) : (
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={() => addToList(item.id)}
                          disabled={addingMediaId === item.id}
                          className="shrink-0"
                        >
                          {t('common.add')}
                        </Button>
                      )
                    ) : (
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={(e) => {
                          e.stopPropagation()
                          addAllTracks(item.id)
                        }}
                        disabled={addingAllAlbumId === item.id}
                        className="shrink-0"
                      >
                        {t('addMedia.addAll')}
                      </Button>
                    )}
                  </div>

                  {expanded && (
                    <div className="px-3 sm:px-4 pb-3 pl-10 sm:pl-12">
                      {loadingAlbumId === item.id && !tracks ? (
                        <p className="caption py-2">{t('common.loading')}</p>
                      ) : tracks && tracks.length > 0 ? (
                        <div className="divide-y divide-line-subtle">
                          <p className="group-label px-3 py-1.5">
                            {t('mediaType.tracks')}
                          </p>
                          {tracks.map((file, idx) => {
                            const trackAdded = addedTracks.has(file.id)
                            return (
                              <div key={file.id} className="flex items-center gap-2 px-3 py-2">
                                <span className="w-6 caption tabular-nums shrink-0">
                                  {file.track_number ?? idx + 1}
                                </span>
                                <span className="flex-1 min-w-0 text-sm truncate">{file.title}</span>
                                <span className="caption tabular-nums shrink-0">
                                  {formatDuration(file.duration_seconds, { fallback: '' })}
                                </span>
                                {trackAdded ? (
                                  <span
                                    className="p-1.5 text-primary-300 shrink-0"
                                    aria-label={t('addMedia.added')}
                                  >
                                    <FiCheck />
                                  </span>
                                ) : (
                                  <IconButton
                                    variant="ghost"
                                    size="sm"
                                    onClick={() => addTrack(file.id)}
                                    disabled={addingTrackId === file.id || addingAllAlbumId === item.id}
                                    aria-label={t('common.add')}
                                    className="shrink-0"
                                  >
                                    <FiPlus />
                                  </IconButton>
                                )}
                              </div>
                            )
                          })}
                        </div>
                      ) : tracks ? (
                        <p className="caption py-2">
                          {t('search.noResults', { query: item.title })}
                        </p>
                      ) : null}
                    </div>
                  )}
                </li>
              )
            })}
          </ul>
          {mode === 'playlist' && results.tracks.length > 0 && (
            <section className="space-y-2">
              <h3 className="group-label">{t('mediaType.tracks')}</h3>
              <ol className="-mx-3 divide-y divide-line-subtle sm:-mx-4">
                {results.tracks.map((track) => (
                  <TrackRow
                    key={track.media_file_id}
                    index={track.track_number ?? ''}
                    title={track.track_title}
                    artist={track.artist}
                    album={track.album_title}
                    cover={{ src: track.poster_url }}
                    durationSeconds={track.duration_seconds}
                    actions={addedTracks.has(track.media_file_id) ? (
                      <span className="p-1.5 text-primary-300 shrink-0" aria-label={t('addMedia.added')}><FiCheck /></span>
                    ) : (
                      <IconButton
                        variant="ghost"
                        size="sm"
                        onClick={() => addTrack(track.media_file_id)}
                        disabled={addingTrackId === track.media_file_id || addingAllAlbumId === track.album_id}
                        aria-label={t('common.add')}
                        className="shrink-0"
                      >
                        <FiPlus />
                      </IconButton>
                    )}
                  />
                ))}
              </ol>
            </section>
          )}
          </>
        )}
      </div>
    </Dialog>
  )
}
