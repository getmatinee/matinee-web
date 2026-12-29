// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Download-for-offline action on the detail pages, native shell only
'use client'

import { useEffect, useState } from 'react'
import { FiAlertCircle, FiCheckCircle, FiClock, FiDownload, FiX } from 'react-icons/fi'
import { isNativeApp } from '@/lib/runtimeConfig'
import {
  cancelDownload,
  enqueueDownload,
  removeDownload,
  type DownloadRequest,
} from '@/lib/offline/downloadManager'
import { useOfflineItem } from '@/lib/offline/useOfflineItem'
import { downloadFailureText, downloadProgressLabel } from '@/lib/offline/progressLabel'
import { useConfirm } from '@/contexts/ConfirmContext'
import { useTranslation } from '@/lib/i18n'
import { useToast } from '@/lib/useToast'
import { Spinner } from '@/components/ui/Spinner'
import { Button, type ButtonProps } from '@/components/ui/Button'

interface DownloadButtonProps {
  request: DownloadRequest | null
  onRequestOptions?: () => void
  size?: ButtonProps['size']
}

export default function DownloadButton({ request, onRequestOptions, size = 'md' }: DownloadButtonProps) {
  const { t } = useTranslation()
  const confirm = useConfirm()
  const toast = useToast()
  const item = useOfflineItem(request?.mediaId)
  const [native, setNative] = useState(false)
  useEffect(() => setNative(isNativeApp()), [])

  if (!native || !request) return null
  if (!onRequestOptions && request.files.length === 0) return null

  const start = () => {
    if (onRequestOptions) onRequestOptions()
    else {
      enqueueDownload(request).catch((err) => {
        toast.error('offline.enqueueFailed', { error: err instanceof Error ? err.message : String(err) })
      })
    }
  }

  // Series items can be ready while another season is missing, so only a request with all its files present counts as downloaded
  const allFilesPresent =
    Boolean(item) &&
    request.files.length > 0 &&
    request.files.every((f) => item!.files.some((e) => e.mediaFileId === f.mediaFileId))

  const cancelConfirmKey =
    request.mediaType === 'music'
      ? 'offline.cancelConfirmMusic'
      : request.mediaType === 'audiobook'
        ? 'offline.cancelConfirmAudiobook'
        : request.mediaType === 'tv_series' || request.mediaType === 'documentary_series'
          ? 'offline.cancelConfirm'
          : 'offline.cancelConfirmVideo'

  if (item?.status === 'queued' || item?.status === 'downloading') {
    return (
      <Button
        variant="secondary"
        size={size}
        onClick={async () => {
          if (await confirm({ title: item.title, message: t(cancelConfirmKey), confirmLabel: t('offline.cancelDownload'), tone: 'danger' })) {
            void cancelDownload(item).catch(() => toast.error('offline.cancelFailed'))
          }
        }}
        title={t('offline.cancelDownload')}
      >
        {item.status === 'queued' && item.reason ? (
          <FiClock />
        ) : (
          <span className="relative w-4 h-4">
            <span className="absolute inset-0 rounded-full border-2 border-line-strong" />
            <Spinner size="sm" tone="accent" className="absolute inset-0" />
          </span>
        )}
        <span>{downloadProgressLabel(t, item)}</span>
        <FiX className="text-ink-50" />
      </Button>
    )
  }

  if (item?.status === 'error') {
    return (
      <Button variant="danger" size={size} onClick={start} title={downloadFailureText(t, item) || undefined}>
        <FiAlertCircle /> {t('offline.retry')}
      </Button>
    )
  }

  if (item?.status === 'ready' && allFilesPresent) {
    return (
      <Button
        variant="secondary"
        size={size}
        onClick={async () => {
          if (await confirm({ title: item.title, message: t('offline.removeConfirm'), confirmLabel: t('common.remove'), tone: 'danger' })) {
            void removeDownload(item).catch(() => toast.error('offline.removeFailed'))
          }
        }}
      >
        <FiCheckCircle /> {t('offline.downloaded')}
      </Button>
    )
  }

  return (
    <Button variant="secondary" size={size} onClick={start}>
      <FiDownload /> {t('common.download')}
    </Button>
  )
}
