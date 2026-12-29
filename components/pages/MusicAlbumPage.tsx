// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Music album detail page with cover, review and the disc-grouped track list, working offline from the download catalog

'use client'

import { Fragment, useState } from 'react'
import { useAuth } from '@/contexts/AuthContext'
import { canManageContent } from '@/lib/contentAccess'
import { useMusicPlayer } from '@/contexts/MusicPlayerContext'
import { useTranslation } from '@/lib/i18n'
import Link from 'next/link'
import { artistPath } from '@/lib/mediaRoutes'
import GenreLinks from '@/components/media/GenreLinks'
import { useAlbumDetail } from '@/lib/useAlbumDetail'
import { countDiscs, sortAlbumFiles, startsNewDisc, trackTitleFromFile } from '@/lib/albumFiles'
import { mediaDownloadRequest, trackProgressPercent } from '@/lib/musicTracks'
import { chapterStartTime } from '@/lib/audiobookResume'
import MediaMetadataModal from '@/components/admin/MediaMetadataModal'
import MediaDetailHero from '@/components/media/MediaDetailHero'
import { DetailFacts } from '@/components/media/DetailFacts'
import AddToPlaylistButton from '@/components/media/AddToPlaylistButton'
import DiscHeaderRow from '@/components/media/DiscHeaderRow'
import FavoriteTrackButton from '@/components/media/FavoriteTrackButton'
import TrackRow from '@/components/media/TrackRow'
import DownloadButton from '@/components/offline/DownloadButton'
import { useOffline } from '@/lib/offline/OfflineProvider'
import { FiPlay } from 'react-icons/fi'
import { formatDuration } from '@/lib/format'
import { Alert, RetryAlert } from '@/components/ui/Alert'
import { Badge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { MoreMenu } from '@/components/ui/MoreMenu'
import { EmptyState } from '@/components/ui/EmptyState'
import { countText } from '@/lib/countText'

interface MusicAlbumPageProps {
  mediaId: string
}

export default function MusicAlbumPage({ mediaId }: MusicAlbumPageProps) {
  const { user, account } = useAuth()
  const { isOffline } = useOffline()
  const { playAlbum, currentTrack, isPlaying } = useMusicPlayer()
  const { t } = useTranslation()
  const [editOpen, setEditOpen] = useState(false)
  const {
    album,
    loading,
    failed,
    refetch,
    coverUrl,
    coverFailed,
    backdropUrl,
    fileStates,
    trackPlayable,
    trackUnavailable,
    albumUnavailable,
  } = useAlbumDetail(mediaId)

  if (loading) {
    return <EmptyState>{t('common.loading')}</EmptyState>
  }

  if (!album && failed) {
    return (
      <RetryAlert retryLabel={t('common.retry')} onRetry={() => void refetch()}>
        {t('musicAlbum.loadFailed')}
      </RetryAlert>
    )
  }

  if (!album) {
    return <EmptyState>{t('musicAlbum.notFound')}</EmptyState>
  }

  const files = sortAlbumFiles<any>(album.files)
  const discCount = countDiscs(files)
  const isCurrent = (fileId: string) => currentTrack?.mediaFileId === fileId
  const downloadRequest = mediaDownloadRequest(mediaId, album, files)

  const totalSeconds = files.reduce((sum: number, file: any) => sum + (file.duration_seconds ?? 0), 0)
  const canEdit = !isOffline && canManageContent(user, account)

  return (
    <div className="space-y-12 pb-24">
      <MediaDetailHero
        compact
        title={album.title}
        overview={album.overview}
        posterUrl={coverUrl}
        artShape="square"
        artInBand
        onArtError={coverFailed}
        backdropUrl={backdropUrl}
        subtitle={
          album.album_artist &&
          (album.media_type === 'music' && !isOffline ? (
            <Link href={artistPath(album.album_artist)} className="hover:text-primary-300">
              {album.album_artist}
            </Link>
          ) : (
            album.album_artist
          ))
        }
        meta={
          <>
            <DetailFacts>
              {album.release_date && <span>{String(album.release_date).slice(0, 4)}</span>}
              <span>{countText(t, 'tracks', files.length)}</span>
              {totalSeconds > 0 && <span>{formatDuration(totalSeconds)}</span>}
            </DetailFacts>
            <GenreLinks genres={album.genres} libraryId={isOffline ? null : album.library_id} />
          </>
        }
      >
        {albumUnavailable && <Alert tone="warning" className="mb-4 max-w-xl">{t('detailCommon.filesMissing')}</Alert>}
        <div className="flex flex-wrap items-center gap-2">
          {files.some((file: any) => trackPlayable(file.id)) && (
            <Button variant="primary" size="xl" className="mr-2" onClick={() => playAlbum(album, { playable: trackPlayable })}>
              <FiPlay />
              {t('musicAlbum.playAlbum')}
            </Button>
          )}
          <DownloadButton request={downloadRequest} size="xl" />
          <MoreMenu
            size="xl"
            actions={canEdit ? [{ label: t('detailCommon.editMetadata'), onSelect: () => setEditOpen(true) }] : []}
          />
        </div>
      </MediaDetailHero>

      <ol className="divide-y divide-line-subtle">
        {files.map((file: any, idx: number) => (
          <Fragment key={file.id}>
            {discCount > 1 && startsNewDisc(files, idx) && (
              <DiscHeaderRow disc={file.disc_number ?? 1} first={idx === 0} />
            )}
            <TrackRow
              index={file.track_number ?? idx + 1}
              title={trackTitleFromFile(file)}
              current={isCurrent(file.id)}
              playing={isPlaying}
              disabled={!trackPlayable(file.id)}
              onSelect={() =>
                playAlbum(album, { fileId: file.id, startTime: chapterStartTime(fileStates[file.id]), playable: trackPlayable })
              }
              artist={file.artist && file.artist !== album.album_artist ? file.artist : undefined}
              progress={trackProgressPercent(fileStates[file.id])}
              showProgress={trackProgressPercent(fileStates[file.id]) > 0}
              durationSeconds={file.duration_seconds}
              note={
                trackUnavailable(file.id) ? (
                  <Badge className="shrink-0" title={t('detailCommon.fileMissing')}>
                    {t('detailCommon.fileUnavailable')}
                  </Badge>
                ) : undefined
              }
              actions={
                <>
                  {!isOffline && album.media_type === 'music' && (
                    <FavoriteTrackButton mediaFileId={file.id} />
                  )}
                  {!isOffline && <AddToPlaylistButton mediaFileId={file.id} />}
                </>
              }
            />
          </Fragment>
        ))}
      </ol>
      <MediaMetadataModal
        open={editOpen}
        onClose={() => setEditOpen(false)}
        mediaId={album.id}
        mediaType={album.media_type}
        onUpdated={refetch}
      />
    </div>
  )
}
