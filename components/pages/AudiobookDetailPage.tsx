// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Audiobook detail page with cover, blurb, chapters and credits, playing through the music player and working offline

'use client'

import { Fragment, useState } from 'react'
import { formatDuration } from '@/lib/format'
import { useAuth } from '@/contexts/AuthContext'
import { canManageContent } from '@/lib/contentAccess'
import { useMusicPlayer } from '@/contexts/MusicPlayerContext'
import { useTranslation } from '@/lib/i18n'
import { useAlbumDetail } from '@/lib/useAlbumDetail'
import { countDiscs, sortAlbumFiles, startsNewDisc, trackTitleFromFile } from '@/lib/albumFiles'
import { mediaDownloadRequest } from '@/lib/musicTracks'
import { audiobookResumePoint, chapterStartTime } from '@/lib/audiobookResume'
import MediaMetadataModal from '@/components/admin/MediaMetadataModal'
import MediaDetailHero from '@/components/media/MediaDetailHero'
import Credits from '@/components/media/Credits'
import { DetailFacts } from '@/components/media/DetailFacts'
import { buildAudiobookCredits } from '@/lib/credits'
import GenreLinks from '@/components/media/GenreLinks'
import DiscHeaderRow from '@/components/media/DiscHeaderRow'
import TrackRow from '@/components/media/TrackRow'
import DownloadButton from '@/components/offline/DownloadButton'
import { useOffline } from '@/lib/offline/OfflineProvider'
import { setWatched } from '@/lib/watched'
import { useToast } from '@/lib/useToast'
import { FiPlay } from 'react-icons/fi'
import { Alert, RetryAlert } from '@/components/ui/Alert'
import { Badge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { MoreMenu } from '@/components/ui/MoreMenu'
import { EmptyState } from '@/components/ui/EmptyState'
import { bookSeriesPath } from '@/lib/mediaRoutes'
import { countText } from '@/lib/countText'

interface AudiobookDetailPageProps {
  mediaId: string
}

export default function AudiobookDetailPage({ mediaId }: AudiobookDetailPageProps) {
  const { user, account } = useAuth()
  const { isOffline } = useOffline()
  const { playAlbum, currentTrack, isPlaying } = useMusicPlayer()
  const { t } = useTranslation()
  const toast = useToast()
  const [editOpen, setEditOpen] = useState(false)
  const {
    album: book,
    loading,
    failed,
    refetch,
    coverUrl,
    coverFailed,
    backdropUrl,
    fileStates,
    refreshPlaybackState,
    trackPlayable,
    trackUnavailable,
    albumUnavailable,
  } = useAlbumDetail(mediaId)

  if (loading) {
    return <EmptyState>{t('common.loading')}</EmptyState>
  }

  if (!book && failed) {
    return (
      <RetryAlert retryLabel={t('common.retry')} onRetry={() => void refetch()}>
        {t('audiobook.loadFailed')}
      </RetryAlert>
    )
  }

  if (!book) {
    return <EmptyState>{t('audiobook.notFound')}</EmptyState>
  }

  const files = sortAlbumFiles<any>(book.files)
  const discCount = countDiscs(files)
  const isCurrent = (fileId: string) => currentTrack?.mediaFileId === fileId
  const totalSeconds = files.reduce((sum: number, file: any) => sum + (file.duration_seconds ?? 0), 0)
  const finished = files.length > 0 && files.every((file: any) => fileStates[file.id]?.watched)
  const playableFiles = files.filter((file: any) => trackPlayable(file.id))
  const resume = audiobookResumePoint(playableFiles, fileStates)
  const toggleFinished = async () => {
    try {
      await setWatched(mediaId, !finished)
      await refreshPlaybackState()
    } catch {
      toast.error('watched.updateFailed')
    }
  }
  const toggleFileWatched = async (fileId: string) => {
    try {
      await setWatched(mediaId, !fileStates[fileId]?.watched, { mediaFileId: fileId })
      await refreshPlaybackState()
    } catch {
      toast.error('watched.updateFailed')
    }
  }

  const downloadRequest = mediaDownloadRequest(mediaId, book, files)

  const credits = buildAudiobookCredits(
    book,
    book.book_series && !isOffline ? bookSeriesPath(book.book_series, book.library_id || undefined) : undefined,
  )

  return (
    <div className="space-y-12 pb-24">
      <MediaDetailHero
        compact
        title={book.title}
        overview={book.overview}
        posterUrl={coverUrl}
        artShape="square"
        artInBand
        onArtError={coverFailed}
        backdropUrl={backdropUrl}
        subtitle={book.album_artist}
        meta={
          <>
            <DetailFacts>
              {book.release_date && <span>{String(book.release_date).slice(0, 4)}</span>}
              <span>{countText(t, 'chapters', files.length)}</span>
              {totalSeconds > 0 && <span>{formatDuration(totalSeconds)}</span>}
            </DetailFacts>
            <GenreLinks genres={book.genres} libraryId={isOffline ? null : book.library_id} />
          </>
        }
      >
        {albumUnavailable && <Alert tone="warning" className="mb-4 max-w-xl">{t('detailCommon.filesMissing')}</Alert>}
        <div className="flex flex-wrap items-center gap-2">
          {playableFiles.length > 0 && (
            <Button
              variant="primary"
              size="xl"
              className="mr-2"
              onClick={() =>
                playAlbum(book, {
                  fileId: resume.fileId ?? undefined,
                  startTime: resume.startTime,
                  playable: trackPlayable,
                })
              }
            >
              <FiPlay />
              {resume.resuming ? t('detailCommon.resume') : t('audiobook.playAudiobook')}
            </Button>
          )}
          {!isOffline && files.length > 0 && (
            <span className="hidden sm:contents">
              <Button variant="ghost" size="xl" onClick={toggleFinished}>
                {finished ? t('watched.markUnfinished') : t('watched.markFinished')}
              </Button>
            </span>
          )}
          <DownloadButton request={downloadRequest} size="xl" />
          <MoreMenu
            size="xl"
            narrowActions={
              !isOffline && files.length > 0
                ? [
                    {
                      label: finished ? t('watched.markUnfinished') : t('watched.markFinished'),
                      onSelect: () => void toggleFinished(),
                    },
                  ]
                : []
            }
            actions={
              !isOffline && canManageContent(user, account)
                ? [{ label: t('detailCommon.editMetadata'), onSelect: () => setEditOpen(true) }]
                : []
            }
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
                playAlbum(book, { fileId: file.id, startTime: chapterStartTime(fileStates[file.id]), playable: trackPlayable })
              }
              progress={fileStates[file.id]?.progress_percent}
              showProgress={
                !fileStates[file.id]?.watched && (fileStates[file.id]?.progress_percent ?? 0) > 0
              }
              watched={fileStates[file.id]?.watched}
              durationSeconds={file.duration_seconds}
              note={
                trackUnavailable(file.id) ? (
                  <Badge className="shrink-0" title={t('detailCommon.fileMissing')}>
                    {t('detailCommon.fileUnavailable')}
                  </Badge>
                ) : undefined
              }
              onToggleWatched={isOffline ? undefined : () => toggleFileWatched(file.id)}
            />
          </Fragment>
        ))}
      </ol>
      <Credits rows={credits} />
      <MediaMetadataModal
        open={editOpen}
        onClose={() => setEditOpen(false)}
        mediaId={book.id}
        mediaType={book.media_type}
        onUpdated={refetch}
      />
    </div>
  )
}
