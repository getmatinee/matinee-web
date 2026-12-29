// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Binding for the app-local BackgroundDownloader plugin, whose native side polls render status and resumes transfers across backgrounding and screen lock

import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core'
import { getFilesystem, getDataDirectory, getFileUri, OFFLINE_MEDIA_DIR } from '@/lib/native/capacitor'
import { isNativeApp } from '@/lib/runtimeConfig'
import { translateStatic } from '@/lib/i18n'

export interface NativeDownloadJob {
  id: string
  mediaId: string
  owner: string
  itemTitle: string
  fileIndex: number
  totalFiles: number
  statusUrl: string
  downloadUrl: string
  cancelUrl: string
  cancelBody: string
  prepareUrl: string
  prepareBody: string
  headers: Record<string, string>
  destDir: string
  container: string
  needsPolling: boolean
}

export type DownloadFailureReason = 'storage_full' | 'network' | 'interrupted' | 'auth' | 'server' | 'render_failed'

export interface NativeJobState extends NativeDownloadJob {
  state: 'queued' | 'preparing' | 'transferring' | 'deferred' | 'completed' | 'failed' | 'cancelled'
  phase: 'preparing' | 'transferring'
  progress: number
  bytesDownloaded: number
  totalBytes: number
  error?: string
  reason?: DownloadFailureReason
  retryable: boolean
  finalPath?: string
  sizeBytes: number
}

export interface DownloadProgressEvent {
  id: string
  mediaId: string
  phase: 'preparing' | 'transferring'
  progress: number
  bytes: number
  total: number
}

export interface DownloadCompletedEvent {
  id: string
  mediaId: string
  finalPath: string
  sizeBytes: number
  container: string
}

export interface DownloadFailedEvent {
  id: string
  mediaId: string
  error: string
  reason?: DownloadFailureReason
  retryable: boolean
}

interface DownloadCancelledEvent {
  retryable?: boolean
  id: string
  mediaId: string
}

// Deferred means Android refused the foreground service, so the jobs wait for the next app foreground
interface NativeStartResult {
  deferred?: boolean
}

export interface BackgroundDownloaderPlugin {
  enqueue(options: { jobs: NativeDownloadJob[] }): Promise<NativeStartResult | undefined>
  refreshHeaders(options: { owner: string; headers: Record<string, string> }): Promise<NativeStartResult | undefined>
  getFreeSpace(options: { path: string }): Promise<{ freeBytes: number }>
  cancel(options: { id: string; keepPartial?: boolean }): Promise<void>
  getState(): Promise<{ running: boolean; jobs: NativeJobState[] }>
  acknowledge(options: { ids: string[] }): Promise<void>
  setStrings(options: { strings: Record<string, string> }): Promise<void>
  addListener(
    eventName: 'downloadProgress',
    listener: (event: DownloadProgressEvent) => void,
  ): Promise<PluginListenerHandle>
  addListener(
    eventName: 'downloadCompleted',
    listener: (event: DownloadCompletedEvent) => void,
  ): Promise<PluginListenerHandle>
  addListener(
    eventName: 'downloadFailed',
    listener: (event: DownloadFailedEvent) => void,
  ): Promise<PluginListenerHandle>
  addListener(
    eventName: 'downloadCancelled',
    listener: (event: DownloadCancelledEvent) => void,
  ): Promise<PluginListenerHandle>
  addListener(eventName: 'openDownloads', listener: () => void): Promise<PluginListenerHandle>
}

export const BackgroundDownloader = registerPlugin<BackgroundDownloaderPlugin>('BackgroundDownloader')

export function isNativeDownloaderAvailable(): boolean {
  return (
    isNativeApp() &&
    ['android', 'ios'].includes(Capacitor.getPlatform()) &&
    Capacitor.isPluginAvailable('BackgroundDownloader')
  )
}

export async function syncNativeStrings(): Promise<void> {
  if (!isNativeDownloaderAvailable()) return
  try {
    await BackgroundDownloader.setStrings({
      strings: {
        channelName: translateStatic('common.downloads'),
        channelDesc: translateStatic('notifications.downloadChannelDesc'),
        downloadingTitle: translateStatic('offline.downloading'),
        starting: translateStatic('notifications.downloadStarting'),
        filePrefix: translateStatic('notifications.downloadFilePrefix'),
        preparingPrefix: translateStatic('notifications.downloadPreparingPrefix'),
        cancel: translateStatic('common.cancel'),
        doneTitle: translateStatic('notifications.downloadsFinishedTitle'),
        doneBody: translateStatic('notifications.downloadsFinishedBody'),
        incompleteTitle: translateStatic('notifications.downloadsIncompleteTitle'),
        incompleteBodyOne: translateStatic('notifications.downloadsIncompleteBodyOne'),
        incompleteBody: translateStatic('notifications.downloadsIncompleteBody'),
        storageFull: translateStatic('notifications.downloadStorageFull'),
        storageError: translateStatic('notifications.downloadStorageError'),
        waitingTitle: translateStatic('notifications.downloadsWaitingTitle'),
        waitingBody: translateStatic('notifications.downloadsWaitingBody'),
        moveFailed: translateStatic('notifications.downloadMoveFailed'),
        serverRejected: translateStatic('notifications.downloadServerRejected'),
        renderFailed: translateStatic('notifications.downloadRenderFailed'),
        renderGone: translateStatic('notifications.downloadRenderGone'),
        renderTimeout: translateStatic('notifications.downloadRenderTimeout'),
        unexpectedStatus: translateStatic('notifications.downloadUnexpectedStatus'),
        closedEarly: translateStatic('notifications.downloadClosedEarly'),
        statusEndpoint: translateStatic('notifications.downloadStatusEndpoint'),
        networkUnavailable: translateStatic('notifications.downloadNetworkUnavailable'),
      },
    })
  } catch {}
}

// Null when the native side cannot tell, which the caller treats as no limit rather than a full disk
export async function getFreeSpace(path: string): Promise<number | null> {
  try {
    const { freeBytes } = await BackgroundDownloader.getFreeSpace({ path })
    return Number.isFinite(freeBytes) && freeBytes >= 0 ? freeBytes : null
  } catch {
    return null
  }
}

export async function getAbsoluteMediaDir(): Promise<string | null> {
  const Filesystem = getFilesystem()
  const Directory = getDataDirectory()
  try {
    await Filesystem.mkdir({ path: OFFLINE_MEDIA_DIR, directory: Directory, recursive: true })
  } catch {}
  const uri = await getFileUri(OFFLINE_MEDIA_DIR)
  if (!uri) return null
  return uri.startsWith('file://') ? uri.slice('file://'.length) : uri
}
