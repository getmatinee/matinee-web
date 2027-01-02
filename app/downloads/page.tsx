// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Lists the native shell's downloads with their storage usage and lets the user remove them

'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { FiDownload, FiRefreshCw, FiTrash2 } from 'react-icons/fi'
import { isNativeApp } from '@/lib/runtimeConfig'
import { canRetryDownload, removeDownload, retryDownload } from '@/lib/offline/downloadManager'
import { getStoredItems, itemLocalPaths, itemSizeBytes, type DownloadedItem } from '@/lib/offline/catalog'
import { inspectDownloadStorage, removeUnassignedDownloads, type DownloadStorage } from '@/lib/offline/storage'
import { useCatalogItems, useLocalArtwork } from '@/lib/offline/useOfflineItem'
import { downloadFailureText, downloadProgressLabel } from '@/lib/offline/progressLabel'
import CoverPlaceholder from '@/components/media/CoverPlaceholder'
import { Button, IconButton } from '@/components/ui/Button'
import { DisplayTitle } from '@/components/ui/Typography'
import { Alert } from '@/components/ui/Alert'
import { ProgressBar } from '@/components/ui/ProgressBar'
import { EmptyState } from '@/components/ui/EmptyState'
import { formatBytes } from '@/lib/format'
import { isAudioType } from '@/lib/mediaTypes'
import { mediaDetailPath } from '@/lib/mediaRoutes'
import { isSquareType } from '@/lib/posterLayout'
import { useConfirm } from '@/contexts/ConfirmContext'
import { usePageTitle } from '@/lib/usePageTitle'
import { useToast } from '@/lib/useToast'
import { useTranslation } from '@/lib/i18n'

const TYPE_LABEL_KEYS: Record<string, string> = {
  movie: 'mediaType.movie',
  tv_series: 'mediaType.series',
  documentary: 'mediaType.documentary',
  documentary_series: 'mediaType.documentarySeries',
  music: 'mediaType.album',
  audiobook: 'mediaType.audiobook',
}

export default function DownloadsPage() {
  const { t } = useTranslation()
  usePageTitle(t('common.downloads'))
  const items = useCatalogItems()
  // Deferred to an effect. isNativeApp explains why
  const [native, setNative] = useState(false)
  useEffect(() => setNative(isNativeApp()), [])

  const confirm = useConfirm()
  const toast = useToast()
  const [storage, setStorage] = useState<DownloadStorage | null>(null)
  const [storageError, setStorageError] = useState(false)
  const [storageEpoch, setStorageEpoch] = useState(0)
  const [removing, setRemoving] = useState(false)
  const storedFiles = getStoredItems().map((item) => item.storageId + ':' + itemLocalPaths(item).length).join(',')
  useEffect(() => {
    if (!native) return
    let cancelled = false
    void inspectDownloadStorage().then((next) => {
      if (!cancelled) { setStorage(next); setStorageError(false) }
    }).catch(() => { if (!cancelled) setStorageError(true) })
    return () => { cancelled = true }
  }, [native, storedFiles, storageEpoch])

  const removeUnassigned = async () => {
    if (!await confirm({ title: t('downloads.removeUnassigned'), message: t('downloads.removeUnassignedConfirm'), confirmLabel: t('common.remove'), tone: 'danger' })) return
    setRemoving(true)
    try {
      await removeUnassignedDownloads()
    } catch {
      toast.error('offline.removeFailed')
    } finally {
      setRemoving(false)
      setStorageEpoch((epoch) => epoch + 1)
    }
  }

  return (
    <div className="space-y-8 pb-24">
      <header>
        <DisplayTitle>{t('common.downloads')}</DisplayTitle>
      </header>

      {!native && (
        <Alert>
          {t('offline.nativeOnly')}
        </Alert>
      )}

      {native && items.length === 0 && (
        <EmptyState icon={<FiDownload className="w-8 h-8" />}>{t('downloads.empty')}</EmptyState>
      )}

      {native && items.length > 0 && (
        <>
          <ul className="divide-y divide-line-subtle">
            {items.map((item) => (
              <DownloadRow key={item.mediaId} item={item} t={t} />
            ))}
          </ul>
        </>
      )}
      {native && storage && (
        <p className="body-secondary">{t('downloads.totalUsage', { size: formatBytes(storage.totalBytes) })}</p>
      )}
      {native && storage && storage.unassignedPaths.length > 0 && (
        <div className="flex flex-wrap items-center gap-3">
          <p className="body-secondary">{t('downloads.unassignedUsage', { size: formatBytes(storage.unassignedBytes) })}</p>
          <Button variant="danger" disabled={removing} onClick={() => void removeUnassigned()}>
            {t('downloads.removeUnassigned')}
          </Button>
        </div>
      )}
      {native && storageError && (
        <Alert>
          <p>{t('downloads.storageFailed')}</p>
          <Button variant="secondary" onClick={() => setStorageEpoch((epoch) => epoch + 1)}>{t('common.retry')}</Button>
        </Alert>
      )}
    </div>
  )
}

function DownloadRow({
  item,
  t,
}: {
  item: DownloadedItem
  t: (key: string, vars?: Record<string, string>) => string
}) {
  const confirm = useConfirm()
  const toast = useToast()
  const poster = useLocalArtwork(item.artwork.poster)
  const [brokenPoster, setBrokenPoster] = useState<string | null>(null)
  const size = itemSizeBytes(item)
  const inProgress = item.status === 'queued' || item.status === 'downloading'
  const waiting = item.status === 'queued' && Boolean(item.reason)
  const failure = item.status === 'error' ? downloadFailureText(t, item) : ''
  const [retrying, setRetrying] = useState(false)
  const isAudio = isAudioType(item.mediaType)
  const square = isSquareType(item.mediaType)
  const audioKbps = isAudio ? item.files.find((f) => f.audioKbps)?.audioKbps : undefined
  const qualityNote = isAudio
    ? audioKbps
      ? t('downloads.qualityKbps', { kbps: String(audioKbps) })
      : t('quality.original')
    : ''

  const handleRetry = async () => {
    setRetrying(true)
    try {
      await retryDownload(item)
    } catch (err) {
      toast.error('offline.enqueueFailed', { error: err instanceof Error ? err.message : String(err) })
    } finally {
      setRetrying(false)
    }
  }

  const handleRemove = async () => {
    if (await confirm({ title: item.title, message: t('offline.removeConfirm'), confirmLabel: t('common.remove'), tone: 'danger' })) {
      void removeDownload(item).catch(() => toast.error('offline.removeFailed'))
    }
  }

  return (
    <li className="flex items-center gap-4 py-3">
      <Link
        href={mediaDetailPath(item.mediaType, item.mediaId)}
        className={`relative w-14 ${square ? 'h-14' : 'h-20'} rounded-control overflow-hidden bg-fill-2 shrink-0`}
      >
        {poster && poster !== brokenPoster ? (
          // eslint-disable-next-line @next/next/no-img-element -- local device file
          <img
            src={poster}
            alt={item.title}
            width={56}
            height={square ? 56 : 80}
            onError={() => setBrokenPoster(poster)}
            className="w-full h-full object-cover"
          />
        ) : (
          <CoverPlaceholder alt={item.title} />
        )}
      </Link>

      <div className="flex-1 min-w-0">
        <Link
          href={mediaDetailPath(item.mediaType, item.mediaId)}
          className="font-semibold truncate block hover:text-primary-300 transition-colors"
        >
          {item.title}
        </Link>
        <p className="caption mt-0.5">
          {TYPE_LABEL_KEYS[item.mediaType] ? t(TYPE_LABEL_KEYS[item.mediaType]) : item.mediaType}
          {item.libraryName ? `, ${item.libraryName}` : ''}
          {size > 0 ? `, ${formatBytes(size)}` : ''}
          {qualityNote ? `, ${qualityNote}` : ''}
        </p>
        {inProgress && (
          <div className="mt-2 max-w-xs">
            <p className={waiting ? 'text-xs text-warning-300 mb-1' : 'text-xs text-primary-300 mb-1'}>{downloadProgressLabel(t, item)}</p>
            <ProgressBar
              value={Math.max(0, Math.min(item.progress ?? 0, 100))}
              height="xs"
              barClassName="bg-primary-500 transition-all"
            />
          </div>
        )}
        {item.status === 'error' && (
          <>
            <p className="text-xs text-danger-300 mt-1">{t('downloads.failed')}</p>
            {failure && <p className="text-xs text-danger-300/80 break-words">{failure}</p>}
          </>
        )}
      </div>

      {canRetryDownload(item) && (
        <IconButton
          size="xl"
          aria-label={t('offline.retry')}
          title={t('offline.retry')}
          disabled={retrying}
          onClick={() => void handleRetry()}
          className="shrink-0"
        >
          <FiRefreshCw className="w-4 h-4" />
        </IconButton>
      )}

      <IconButton
        size="xl"
        aria-label={t('common.remove')}
        title={t('common.remove')}
        onClick={handleRemove}
        className="shrink-0"
      >
        <FiTrash2 className="w-4 h-4" />
      </IconButton>
    </li>
  )
}
