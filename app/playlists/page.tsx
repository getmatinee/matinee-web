// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Lets the user create and share music playlists and manage their tracks

'use client'

import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { FiArrowLeft, FiGlobe, FiHeart, FiImage, FiMenu, FiMusic, FiPlay, FiUsers, FiX } from 'react-icons/fi'
import AddMediaSearchModal from '@/components/media/AddMediaSearchModal'
import AddToPlaylistButton from '@/components/media/AddToPlaylistButton'
import FavoriteTrackButton from '@/components/media/FavoriteTrackButton'
import SortSelect from '@/components/libraries/SortSelect'
import { COLLECTION_SORT_OPTIONS, useLibrarySort } from '@/lib/librarySort'
import { api, fetchAllPages } from '@/lib/api'
import { cn } from '@/lib/cn'
import { useTranslation } from '@/lib/i18n'
import { useToast } from '@/lib/useToast'
import { useMusicPlayer } from '@/contexts/MusicPlayerContext'
import { getFavoriteTrackIds, refreshFavoriteTrackIds, useFavoriteTrackIds } from '@/lib/useFavoriteTracks'
import { mediaDetailPath } from '@/lib/mediaRoutes'
import { playableTracksOf, rawTrackToMusicTrack, type RawMusicTrack } from '@/lib/musicTracks'
import { mergePlaylistRows, playlistOrderEntries, withRowPositions, type PlaylistRow } from '@/lib/playlistRows'
import { moveItem } from '@/lib/reorder'
import { useDragReorder } from '@/lib/useDragReorder'
import { CollectionEditBar, CollectionHeader, CollectionOverview, useCollectionListing, useCollectionRoute } from '@/components/media/CollectionPage'
import CoverMosaic from '@/components/media/CoverMosaic'
import { ListCard } from '@/components/media/ListCard'
import MediaCover from '@/components/media/MediaCover'
import ShareCollectionDialog from '@/components/media/ShareCollectionDialog'
import TrackRow from '@/components/media/TrackRow'
import { EmptyState } from '@/components/ui/EmptyState'
import { Spinner } from '@/components/ui/Spinner'
import { useMinBusy, useMinBusySet } from '@/lib/useMinBusy'
import { RetryAlert } from '@/components/ui/Alert'
import { Button, IconButton } from '@/components/ui/Button'
import { MoveButtons } from '@/components/ui/MoveButtons'
import { MoreMenu } from '@/components/ui/MoreMenu'
import { Badge } from '@/components/ui/Badge'
import { Dialog } from '@/components/ui/Dialog'
import { countText } from '@/lib/countText'

interface Playlist {
  id: string
  name: string
  description?: string | null
  cover_url?: string | null
  is_public: boolean
  owner: boolean
  track_count: number
  created_at?: string
  cover_urls?: string[]
}

// Pinned favorites pseudo-playlist, backed by /music/favorites instead of a playlists row
const FAVORITES_ID = 'favorites'

interface GhostTrack {
  id: string
  title: string
  artist?: string
  album?: string
  source?: string
  position: number
}

type Row = PlaylistRow<RawMusicTrack, GhostTrack>

const rowId = (row: Row) => (row.kind === 'ghost' ? row.ghost.id : row.track.media_file_id)

// Favorites stay pinned first and keep their deep link, though the server listing never carries them
const isPinnedPlaylist = (pl: Playlist) => pl.id === FAVORITES_ID
const keepFavoritesDeepLink = (id: string) => id === FAVORITES_ID

function PlaylistsPageInner() {
  const toast = useToast()
  const { t } = useTranslation()
  const { playTracks, currentTrack, isPlaying } = useMusicPlayer()
  const route = useCollectionRoute()
  const [sort, setSort] = useLibrarySort('playlists', 'title_asc')
  const [tracks, setTracks] = useState<RawMusicTrack[]>([])
  const [tracksFailed, setTracksFailed] = useState(false)
  const [reloadKey, setReloadKey] = useState(0)
  const [ghostTracks, setGhostTracks] = useState<GhostTrack[]>([])
  const [synced, setSynced] = useState(false)
  const [addOpen, setAddOpen] = useState(false)
  const [editing, setEditing] = useState(false)
  const [coverOpen, setCoverOpen] = useState(false)
  const coverBusy = useMinBusy()
  const trackRemoveBusy = useMinBusySet()
  const { loaded: favoritesLoaded, count: favoriteCount } = useFavoriteTrackIds()
  const mapEntries = useCallback(
    (fetched: Playlist[]): Playlist[] => [
      { id: FAVORITES_ID, name: t('favorites.title'), is_public: false, owner: false, track_count: 0 },
      ...fetched,
    ],
    [t],
  )
  const {
    entries: playlists,
    setEntries: setPlaylists,
    loading,
    loadError,
    dirtyRef,
    selected,
    sortedEntries: sortedPlaylists,
    createEntry: createPlaylist,
    renameEntry,
    deleteEntry: deletePlaylist,
    togglePublic,
    shareOpen,
    setShareOpen,
  } = useCollectionListing<Playlist>({
    endpoint: '/playlists',
    listKey: 'playlists',
    loadErrorMessage: t('playlists.loadFailed'),
    missingMessage: t('playlists.notFound'),
    saveErrorMessage: t('common.changeSaveFailed'),
    mapEntries,
    isPinned: isPinnedPlaylist,
    keepDeepLink: keepFavoritesDeepLink,
    sort,
    route,
  })
  const loadedIdRef = useRef<string | null>(null)
  const isFavoritesList = selected?.id === FAVORITES_ID
  const playableTracks = useMemo(() => playableTracksOf(tracks), [tracks])
  const rows = useMemo(() => mergePlaylistRows(tracks, ghostTracks), [tracks, ghostTracks])

  // Pruned only on open, since pruning on a track change would pull rows out from under a reader mid-scroll
  useEffect(() => {
    if (!isFavoritesList) return
    const favs = getFavoriteTrackIds()
    if (!favs) return
    setTracks((prev) => prev.filter((tr) => favs.has(tr.media_file_id)))
  }, [isFavoritesList])

  useEffect(() => {
    const id = route.selectedId
    if (!id) return
    setEditing(false)
    setCoverOpen(false)
    // Emptying the list when the same id comes back collapses the scroller and lands the reader at the top
    if (loadedIdRef.current !== id) {
      setTracks([])
      setGhostTracks([])
      setSynced(false)
    }
    setTracksFailed(false)
    let cancelled = false
    const loadDetail = async () => {
      try {
        if (id === FAVORITES_ID) {
          void refreshFavoriteTrackIds()
          const data = await fetchAllPages<RawMusicTrack>('/music/favorites')
          if (cancelled) return
          setTracks(data)
          setGhostTracks([])
          loadedIdRef.current = id
          return
        }
        const { data } = await api.get(`/playlists/${id}`)
        if (cancelled) return
        setTracks(data.tracks || [])
        setGhostTracks(data.ghost_tracks || [])
        setSynced(Boolean(data.playlist?.synced))
        loadedIdRef.current = id
      } catch {
        if (cancelled) return
        setTracks([])
        setGhostTracks([])
        setTracksFailed(true)
        loadedIdRef.current = null
      }
    }
    void loadDetail()
    return () => {
      cancelled = true
    }
  }, [route.selectedId, reloadKey])

  const refreshSelected = useCallback(async () => {
    if (!selected) return
    try {
      if (selected.id === FAVORITES_ID) {
        setTracks(await fetchAllPages<RawMusicTrack>('/music/favorites'))
        return
      }
      const { data } = await api.get(`/playlists/${selected.id}`)
      setTracks(data.tracks || [])
      setGhostTracks(data.ghost_tracks || [])
      setSynced(Boolean(data.playlist?.synced))
    } catch {}
  }, [selected])

  // Synced playlists follow the order of their source, and the favorites are ordered by the day they were added
  const canReorder = editing && Boolean(selected?.owner) && !isFavoritesList && !synced

  const showOrder = (next: Row[]) => {
    const ordered = withRowPositions(next)
    setTracks(ordered.tracks)
    setGhostTracks(ordered.ghosts)
  }

  const saveOrder = (next: Row[]) => {
    if (!selected) return
    void (async () => {
      try {
        await api.put(`/playlists/${selected.id}/order`, { entries: playlistOrderEntries(next) })
        dirtyRef.current = true
      } catch {
        toast.errorMessage(t('common.changeSaveFailed'))
        void refreshSelected()
      }
    })()
  }

  const moveRow = (index: number, step: -1 | 1) => {
    const next = moveItem(rows, index, index + step)
    showOrder(next)
    saveOrder(next)
  }

  const drag = useDragReorder(rows, rowId, showOrder, saveOrder)

  const playPlaylist = (startIndex = 0) => {
    if (playableTracks.length === 0) return
    playTracks(playableTracks.map((tr) => rawTrackToMusicTrack(tr)), startIndex)
  }

  const removeTrack = (fileId: string) => {
    if (!selected) return
    void trackRemoveBusy.run(fileId, async () => {
      try {
        await api.delete(`/playlists/${selected.id}/tracks/${fileId}`)
        setTracks((prev) => prev.filter((tr) => tr.media_file_id !== fileId))
        dirtyRef.current = true
      } catch {
        toast.errorMessage(t('common.changeSaveFailed'))
      }
    })
  }

  const removeGhostTrack = (ghostId: string) => {
    if (!selected) return
    void trackRemoveBusy.run(ghostId, async () => {
      try {
        await api.delete(`/playlists/${selected.id}/ghost-tracks/${ghostId}`)
        setGhostTracks((prev) => prev.filter((g) => g.id !== ghostId))
        dirtyRef.current = true
      } catch {
        toast.errorMessage(t('common.changeSaveFailed'))
      }
    })
  }

  const coverChoices = useMemo(() => {
    const seen = new Set<string>()
    const out: Array<{ url: string; title: string }> = []
    for (const tr of tracks) {
      const url = tr.poster_url
      if (!url || seen.has(url)) continue
      seen.add(url)
      out.push({ url, title: tr.album_title || tr.track_title })
    }
    return out
  }, [tracks])

  const setCover = (url: string) => {
    if (!selected) return
    void coverBusy.run(async () => {
      try {
        await api.put(`/playlists/${selected.id}`, {
          name: selected.name,
          description: selected.description || '',
          is_public: selected.is_public,
          cover_url: url,
        })
        setPlaylists((prev) => prev.map((pl) => (pl.id === selected.id ? { ...pl, cover_url: url || null } : pl)))
        setCoverOpen(false)
      } catch {
        toast.errorMessage(t('common.changeSaveFailed'))
      }
    })
  }

  const dragProps = (row: Row) => (canReorder ? { drag: drag.rowProps(rowId(row)), dragging: drag.draggingId === rowId(row) } : {})

  const editActions = (row: Row, index: number) => (
    <>
      {canReorder && (
        <>
          <span className="hidden cursor-grab text-ink-30 active:cursor-grabbing sm:block" title={t('common.dragToReorder')}>
            <FiMenu className="w-4 h-4" />
          </span>
          <MoveButtons canMoveUp={index > 0} canMoveDown={index < rows.length - 1} onMove={(step) => moveRow(index, step)} />
        </>
      )}
      <IconButton
        variant="danger"
        size="md"
        onClick={() => (row.kind === 'ghost' ? removeGhostTrack(row.ghost.id) : removeTrack(row.track.media_file_id))}
        loading={trackRemoveBusy.isBusy(rowId(row))}
        aria-label={t('common.remove')}
        className="shrink-0"
      >
        <FiX />
      </IconButton>
    </>
  )

  if (route.selectedId) {
    if (!selected) {
      return loadError ?? <EmptyState icon={<Spinner size="md" />}>{t('common.loading')}</EmptyState>
    }
    return (
      <div className="space-y-8 pb-24">
        <Button variant="ghost" size="sm" onClick={route.close}>
          <FiArrowLeft /> {t('common.back')}
        </Button>

        <CollectionHeader
          cover={
            <CoverMosaic
              coverUrls={tracks.map((tr) => tr.poster_url)}
              overrideUrl={selected.cover_url}
              alt={selected.name}
              aspect="square"
              icon={
                isFavoritesList ? (
                  <FiHeart className="w-12 h-12 text-primary-300 fill-current" />
                ) : (
                  <FiMusic className="w-12 h-12 text-primary-300" />
                )
              }
              className="w-48 h-48 sm:w-56 sm:h-56 shrink-0"
            />
          }
          title={selected.name}
          description={selected.description}
          facts={
            <>
              <span>
                {countText(t, 'tracks', isFavoritesList && favoritesLoaded ? favoriteCount : tracksFailed ? selected.track_count : tracks.length + ghostTracks.length)}
              </span>
              {!selected.owner && !isFavoritesList && <span>{t('share.sharedTag')}</span>}
              {selected.is_public && <span>{t('share.publicTag')}</span>}
            </>
          }
          actions={
            <>
              <Button
                variant="primary"
                size="xl"
                className="mr-2"
                onClick={() => playPlaylist(0)}
                disabled={playableTracks.length === 0}
              >
                <FiPlay />
                {t('common.play')}
              </Button>
              {selected.owner && (
                <>
                  <span className="hidden sm:contents">
                    <Button variant="ghost" size="xl" onClick={() => setAddOpen(true)}>
                      {t('playlists.addTracks')}
                    </Button>
                    <Button variant="ghost" size="xl" aria-pressed={editing} onClick={() => setEditing((prev) => !prev)}>
                      {editing ? t('common.done') : t('common.edit')}
                    </Button>
                  </span>
                  <MoreMenu
                    size="xl"
                    narrowActions={[
                      { label: t('playlists.addTracks'), onSelect: () => setAddOpen(true) },
                      { label: editing ? t('common.done') : t('common.edit'), onSelect: () => setEditing((prev) => !prev) },
                    ]}
                    actions={[
                      { label: t('share.share'), onSelect: () => setShareOpen(true) },
                      {
                        label: selected.is_public ? t('share.makePrivate') : t('share.makePublic'),
                        onSelect: () => togglePublic(selected),
                      },
                    ]}
                  />
                </>
              )}
            </>
          }
        />

        {editing && selected.owner && (
          <CollectionEditBar
            name={selected.name}
            placeholder={t('playlists.renamePlaceholder')}
            deleteLabel={t('playlists.deletePlaylist')}
            deleteQuestion={t('playlists.deleteConfirm', { name: selected.name })}
            onRename={(name) => renameEntry(selected, name)}
            onDelete={() => deletePlaylist(selected)}
            extra={
              <Button variant="secondary" size="md" onClick={() => setCoverOpen(true)}>
                <FiImage /> {t('playlists.setCover')}
              </Button>
            }
          />
        )}

        {tracksFailed ? (
          <RetryAlert retryLabel={t('common.retry')} onRetry={() => setReloadKey((key) => key + 1)}>
            {t('playlists.itemsLoadFailed')}
          </RetryAlert>
        ) : tracks.length === 0 && ghostTracks.length === 0 ? (
          <p className="body-secondary py-4">
            {isFavoritesList ? t('favorites.empty') : t('playlists.noTracks')}
          </p>
        ) : (
          <ol className="divide-y divide-line-subtle">
            {rows.map((row, idx) =>
              row.kind === 'track' ? (
                <TrackRow
                  key={row.track.media_file_id}
                  index={idx + 1}
                  title={row.track.track_title}
                  current={currentTrack?.mediaFileId === row.track.media_file_id}
                  playing={isPlaying}
                  onSelect={() => playPlaylist(row.queueIndex)}
                  cover={{ src: row.track.poster_url }}
                  artist={row.track.artist}
                  album={row.track.album_title}
                  albumHref={row.track.album_id ? mediaDetailPath('music', row.track.album_id) : undefined}
                  durationSeconds={row.track.duration_seconds}
                  {...dragProps(row)}
                  wideActions={editing && Boolean(selected.owner)}
                  actions={
                    editing && selected.owner ? (
                      editActions(row, idx)
                    ) : (
                      <>
                        <FavoriteTrackButton mediaFileId={row.track.media_file_id} />
                        <AddToPlaylistButton mediaFileId={row.track.media_file_id} />
                      </>
                    )
                  }
                />
              ) : row.kind === 'gone' ? (
                <TrackRow
                  key={row.track.media_file_id}
                  index={idx + 1}
                  title={row.track.track_title}
                  disabled
                  cover={{ src: row.track.poster_url }}
                  artist={row.track.artist}
                  album={row.track.album_title}
                  durationSeconds={row.track.duration_seconds}
                  note={<Badge className="shrink-0">{t('playlists.unavailable')}</Badge>}
                  {...dragProps(row)}
                  wideActions={editing && Boolean(selected.owner)}
                  actions={editing && selected.owner ? editActions(row, idx) : undefined}
                />
              ) : (
                <TrackRow
                  key={row.ghost.id}
                  index={idx + 1}
                  title={row.ghost.title}
                  disabled
                  cover={{}}
                  artist={row.ghost.artist}
                  album={row.ghost.album}
                  note={
                    <Badge className="shrink-0">
                      {t('playlists.unavailable')}
                      {row.ghost.source ? `, ${row.ghost.source}` : ''}
                    </Badge>
                  }
                  {...dragProps(row)}
                  wideActions={editing && Boolean(selected.owner)}
                  actions={editing && selected.owner ? editActions(row, idx) : undefined}
                />
              ),
            )}
          </ol>
        )}

        <ShareCollectionDialog
          open={shareOpen}
          onClose={() => setShareOpen(false)}
          basePath="/playlists"
          targetId={selected.id}
        />

        <Dialog
          open={coverOpen}
          onClose={() => setCoverOpen(false)}
          title={t('playlists.setCover')}
          size="md"
          footer={
            selected.cover_url ? (
              <Button variant="secondary" onClick={() => setCover('')} loading={coverBusy.busy}>
                {t('playlists.clearCover')}
              </Button>
            ) : undefined
          }
        >
          {coverChoices.length === 0 ? (
            <p className="body-secondary">{t('playlists.coverEmpty')}</p>
          ) : (
            <div className="grid grid-cols-3 sm:grid-cols-4 gap-3">
              {coverChoices.map((choice) => (
                <button
                  key={choice.url}
                  type="button"
                  onClick={() => setCover(choice.url)}
                  disabled={coverBusy.busy}
                  className={cn(
                    'rounded-card overflow-hidden border transition',
                    selected.cover_url === choice.url
                      ? 'border-primary-400 ring-2 ring-primary-edge-60'
                      : 'border-line hover:border-line-strong',
                  )}
                >
                  <MediaCover src={choice.url} alt={choice.title} aspect="square" thumbWidth={240} sizes="150px" />
                </button>
              ))}
            </div>
          )}
        </Dialog>

        <AddMediaSearchModal
          key={selected.id}
          open={addOpen}
          onClose={() => setAddOpen(false)}
          mode="playlist"
          targetId={selected.id}
          targetName={selected.name}
          existingTrackIds={tracks.map((track) => track.media_file_id)}
          onAdded={() => {
            dirtyRef.current = true
            return refreshSelected()
          }}
        />
      </div>
    )
  }

  return (
    <CollectionOverview
      title={t('common.playlists')}
      countLabel={
        !loading && playlists.length > 0
          ? String(playlists.length)
          : undefined
      }
      loading={loading}
      loadError={loadError}
      isEmpty={playlists.length === 0}
      emptyIcon={<FiMusic className="w-10 h-10" />}
      emptyLabel={t('playlists.empty')}
      createLabel={t('playlists.new')}
      createActionLabel={t('common.create')}
      createPlaceholder={t('playlists.newPlaceholder')}
      onCreate={createPlaylist}
      sortControl={<SortSelect value={sort ?? 'title_asc'} onChange={setSort} options={COLLECTION_SORT_OPTIONS} />}
      scrollKey="playlists"
    >
      {sortedPlaylists.map((pl) => (
        <ListCard
          key={pl.id}
          cover={
            <CoverMosaic
              coverUrls={pl.cover_urls}
              overrideUrl={pl.cover_url}
              alt={pl.name}
              aspect="square"
              icon={
                pl.id === FAVORITES_ID ? (
                  <FiHeart className="w-8 h-8 text-primary-300 fill-current" />
                ) : (
                  <FiMusic className="w-8 h-8 text-primary-300" />
                )
              }
            />
          }
          name={pl.name}
          meta={
            <>
              {countText(t, 'tracks', pl.id === FAVORITES_ID && favoritesLoaded ? favoriteCount : pl.track_count)}
              {!pl.owner && pl.id !== FAVORITES_ID && (
                <Badge>
                  <FiUsers className="w-3 h-3" /> {t('share.sharedTag')}
                </Badge>
              )}
              {pl.is_public && (
                <Badge>
                  <FiGlobe className="w-3 h-3" /> {t('share.publicTag')}
                </Badge>
              )}
            </>
          }
          onOpen={() => route.open(pl.id)}
        />
      ))}
    </CollectionOverview>
  )
}

export default function PlaylistsPage() {
  return (
    <Suspense>
      <PlaylistsPageInner />
    </Suspense>
  )
}
