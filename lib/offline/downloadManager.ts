// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Download engine for offline media, natively on Android and iOS and through the in-WebView serial queue elsewhere

import { Capacitor } from '@capacitor/core'
import { api, generateUUID, getApiUrl, getAuthToken, getSessionScope, getDeviceId, resolveAssetUrl } from '@/lib/api'
import { getClientCapabilities, type ClientCapabilities } from '@/lib/codecSupport'
import {
  BackgroundDownloader,
  getAbsoluteMediaDir,
  getFreeSpace,
  isNativeDownloaderAvailable,
  type DownloadCompletedEvent,
  type DownloadFailedEvent,
  type DownloadFailureReason,
  type DownloadProgressEvent,
  type NativeDownloadJob,
  type NativeJobState,
} from '@/lib/native/backgroundDownloader'
import { isSeriesType, mediaApiPath } from '@/lib/mediaRoutes'
import { isNativeApp } from '@/lib/runtimeConfig'
import { translateStatic } from '@/lib/i18n'
import { formatBytes } from '@/lib/format'
import { awaitDownloadReady } from '@/lib/offline/downloadPreparation'
import {
  SubtitlePreparing,
  parseServerSubtitles,
  storeSubtitles,
  subtitleRequestUrl,
  subtitleRetryDelayMs,
  subtitlesWanted,
  type StoredSubtitles,
} from '@/lib/offline/offlineSubtitles'
import { serialCheck } from '@/lib/offline/reachabilityCheck'
import { apiErrorStatus, isServerRefusal } from '@/lib/apiError'
import { isAudioType } from '@/lib/mediaTypes'
import { FREE_SPACE_MARGIN_BYTES, downloadFits, reservedDownloadBytes } from '@/lib/offline/downloadSpace'
import {
  deleteFileQuiet,
  getFilesystem,
  getDataDirectory,
  OFFLINE_ART_DIR,
  OFFLINE_MEDIA_DIR,
} from '@/lib/native/capacitor'
import {
  type DownloadedFile,
  type DownloadedItem,
  type DownloadedSubtitle,
  deleteItem,
  getCatalogSnapshot,
  getOwnedSnapshot,
  getStoredItems,
  getItem,
  loadCatalog,
  updateItem,
  updateItemFile,
  updateItemProgress,
  upsertItem,
} from '@/lib/offline/catalog'
import {
  notifyDownloadFailed,
  notifyDownloadReady,
  registerDownloadNotificationTapRoute,
  requestNotificationPermissionOnce,
} from '@/lib/native/notifications'
import { ensureCarSessionContext } from '@/lib/native/carSession'
import { logNative } from '@/lib/native/debugLog'
import { downloadPhasePercent } from '@/lib/offline/progressLabel'

export interface DownloadRequestFile {
  mediaFileId: string
  title?: string
  artist?: string
  durationSeconds?: number
  episodeId?: string
  seasonNumber?: number
  episodeNumber?: number
  trackNumber?: number
  stillUrl?: string
  tracks?: unknown
}

export interface DownloadRequest {
  mediaId: string
  mediaType: string
  title: string
  libraryId?: string
  libraryName?: string
  certificationAge?: number | null
  posterUrl?: string | null
  backdropUrl?: string | null
  files: DownloadRequestFile[]
  maxHeight?: number
  audioLang?: string
  audioKbps?: number
}

type OwnedDownloadRequest = DownloadRequest & { owner: string; storageId: string }

const queue: OwnedDownloadRequest[] = []
let running = false
let runningStorageId: string | null = null
const cancelled = new Set<string>()
const enqueues = new Map<string, Promise<void>>()

class DownloadCancelledError extends Error {}

function downloadSession(owner: string) {
  const token = getAuthToken()
  if (!token || owner !== getSessionScope()) throw new DownloadCancelledError()
  return { scope: owner, token, baseURL: getApiUrl() }
}

function nativeJobId(item: Pick<DownloadedItem, 'storageId'>, fileId: string): string {
  return item.storageId + '-' + fileId
}

function nativeItem(jobId: string): DownloadedItem | undefined {
  return getStoredItems().find((item) => item.owner && item.storageId && jobId.startsWith(item.storageId + '-'))
}

// Must be byte-identical across prepare, status polling, cancel and the final download, or the client targets a cache key the server never renders
function variantQuery(request: Pick<DownloadRequest, 'maxHeight' | 'audioLang' | 'audioKbps'>): string {
  const params = new URLSearchParams()
  if (request.maxHeight) params.set('max_height', String(request.maxHeight))
  if (request.audioLang) params.set('audio_lang', request.audioLang)
  if (request.audioKbps) params.set('audio_kbps', String(request.audioKbps))
  const audioOnly = Boolean(request.audioKbps) && !request.maxHeight
  if (!audioOnly) {
    const caps = getClientCapabilities()
    params.set('codecs', caps.video_codecs.join(','))
    params.set('audio_codecs', caps.audio_codecs.join(','))
    params.set('containers', caps.containers.join(','))
  }
  const qs = params.toString()
  return qs ? `?${qs}` : ''
}

function variantBody(
  mediaFileId: string,
  request: Pick<DownloadRequest, 'maxHeight' | 'audioLang' | 'audioKbps'> | undefined,
): {
  media_file_id: string
  max_height: number
  audio_lang: string
  audio_kbps: number
} & ClientCapabilities {
  return {
    media_file_id: mediaFileId,
    max_height: request?.maxHeight ?? 0,
    audio_lang: request?.audioLang ?? '',
    audio_kbps: request?.audioKbps ?? 0,
    ...getClientCapabilities(),
  }
}

// JS and native pipelines must write the identical per-file shape into catalog.json
function buildDownloadedFile(
  file: DownloadRequestFile | undefined,
  request: Pick<DownloadRequest, 'maxHeight' | 'audioLang' | 'audioKbps'> | undefined,
  result: { mediaFileId: string; localPath: string; sizeBytes: number; container: string; tracks?: unknown },
): DownloadedFile {
  return {
    mediaFileId: result.mediaFileId,
    localPath: result.localPath,
    sizeBytes: result.sizeBytes,
    container: result.container,
    durationSeconds: file?.durationSeconds,
    title: file?.title,
    artist: file?.artist,
    episodeId: file?.episodeId,
    seasonNumber: file?.seasonNumber,
    episodeNumber: file?.episodeNumber,
    trackNumber: file?.trackNumber,
    maxHeight: request?.maxHeight,
    audioLang: request?.audioLang,
    audioKbps: request?.audioKbps,
    tracks: result.tracks,
  }
}

async function estimateDownloadBytes(owner: string, fileIds: string[]): Promise<number | null> {
  if (fileIds.length === 0) return 0
  try {
    const { data } = await api.post('/downloads/estimate', {
      media_file_ids: fileIds,
    }, { expectedSession: downloadSession(owner) })
    const bytes = Number(data?.bytes)
    return Number.isFinite(bytes) && bytes > 0 ? bytes : null
  } catch {
    return null
  }
}

async function nativeJobsQuiet(): Promise<NativeJobState[]> {
  try {
    return (await BackgroundDownloader.getState()).jobs ?? []
  } catch {
    return []
  }
}

// Resolves to the estimate of the missing files, and the refusal carries its own translated text since it reads as the download error the buttons already show
async function assertFreeSpace(owner: string, fileIds: string[]): Promise<number | null> {
  if (!isNativeDownloaderAvailable()) return null
  const destDir = await getAbsoluteMediaDir()
  if (!destDir) return null
  const [free, estimate, jobs] = await Promise.all([getFreeSpace(destDir), estimateDownloadBytes(owner, fileIds), nativeJobsQuiet()])
  const needed = estimate == null ? null : estimate + reservedDownloadBytes(getStoredItems(), jobs)
  if (downloadFits(free, needed)) return estimate
  throw new Error(
    translateStatic('offline.notEnoughSpace', {
      needed: formatBytes((needed ?? 0) + FREE_SPACE_MARGIN_BYTES),
      free: formatBytes(free ?? 0),
    }),
  )
}

export async function enqueueDownload(input: DownloadRequest): Promise<void> {
  const owner = getSessionScope()
  if (!isNativeApp() || !owner || input.files.length === 0) return
  const key = JSON.stringify([owner, input.mediaId])
  const next = (enqueues.get(key) ?? Promise.resolve()).catch(() => {}).then(async () => {
    const existing = await getItem(input.mediaId, owner)
    if (existing && (existing.status === 'queued' || existing.status === 'downloading')) {
      const pending = existing.pendingRequest as DownloadRequest | undefined
      if (pending && input.files.every((file) => pending.files.some((queued) => queued.mediaFileId === file.mediaFileId)) &&
        input.maxHeight === pending.maxHeight && input.audioLang === pending.audioLang && input.audioKbps === pending.audioKbps) return
      throw new Error(translateStatic('offline.downloadInProgress'))
    }
    const request: OwnedDownloadRequest = { ...input, owner, storageId: existing?.storageId ?? generateUUID() }
    downloadSession(owner)
    logNative(`download enqueue: "${request.title}" ${request.files.length} file(s)`)
    const missingIds = request.files.map((f) => f.mediaFileId).filter((id) => !existing?.files.some((e) => e.mediaFileId === id))
    const estimate = await assertFreeSpace(owner, missingIds)

    downloadSession(owner)
    const item: DownloadedItem = {
      owner, storageId: request.storageId,
      mediaId: request.mediaId,
      mediaType: request.mediaType,
      title: request.title,
      libraryId: request.libraryId ?? existing?.libraryId,
      libraryName: request.libraryName,
      certificationAge: request.certificationAge !== undefined ? request.certificationAge : existing?.certificationAge,
      posterUrl: request.posterUrl ?? existing?.posterUrl,
      backdropUrl: request.backdropUrl ?? existing?.backdropUrl,
      detail: existing?.detail,
      seasons: existing?.seasons,
      episodesBySeason: existing?.episodesBySeason,
      cast: existing?.cast,
      // Keep already-downloaded files, as when adding a season to a series
      files: existing?.files ?? [],
      artwork: existing?.artwork ?? {},
      stills: existing?.stills,
      status: 'queued',
      progress: 0,
      lastError: undefined,
      estimate: estimate == null ? undefined : { bytes: estimate, fileIds: missingIds },
      downloadedAt: new Date().toISOString(),
      serverUrl: getApiUrl(),
      pendingRequest: request,
    }
    await upsertItem(item)

    cancelled.delete(request.storageId)
    if (isNativeDownloaderAvailable()) {
      void startNativeItemDownload(request).catch((err) => handleNativeStartFailure(request, err))
      return
    }
    queue.push(request)
    void processQueue()
  })
  enqueues.set(key, next)
  try { await next } finally { if (enqueues.get(key) === next) enqueues.delete(key) }
}

// Catalog flips right away, keeping completed files as a ready item or removing it, and the pipeline aborts at its next checkpoint
export async function cancelDownload({ mediaId, owner, storageId }: Pick<DownloadedItem, 'mediaId' | 'owner' | 'storageId'>): Promise<void> {
  logNative(`download cancel: ${mediaId}`)
  const item = await getItem(mediaId, owner)
  if (!item || item.storageId !== storageId) return
  for (let i = queue.length - 1; i >= 0; i--) {
    if (queue[i].mediaId === mediaId && queue[i].owner === owner) queue.splice(i, 1)
  }
  cancelled.add(item.storageId)

  // An abandoned server render would hold one of the limited render slots for its full duration
  const request = item.pendingRequest as OwnedDownloadRequest | undefined
  for (const file of request?.files ?? []) {
    if (item.files.some((e) => e.mediaFileId === file.mediaFileId)) continue
    // Native jobs post the server cancel themselves, which also covers cancels while the WebView sleeps
    if (isNativeDownloaderAvailable()) {
      void BackgroundDownloader.cancel({ id: nativeJobId(item, file.mediaFileId), keepPartial: false }).catch(() => {})
    } else if (item.owner === getSessionScope()) {
      void api.post('/downloads/cancel', variantBody(file.mediaFileId, request), {
        timeout: HTTP_TIMEOUT_MS, expectedSession: downloadSession(item.owner),
      }).catch(() => {})
    }
  }

  if (item.files.length > 0) {
    await updateItem(item, finishedPatch())
  } else {
    await deleteItem(item)
  }
}

function finishedPatch(): Partial<DownloadedItem> {
  return {
    status: 'ready',
    progress: 100,
    currentFileIndex: undefined,
    totalFiles: undefined,
    phase: undefined,
    reason: undefined,
    estimate: undefined,
    downloadedAt: new Date().toISOString(),
    pendingRequest: undefined,
  }
}

const SELF_RESUMING: ReadonlySet<DownloadFailureReason> = new Set(['network', 'interrupted'])

// Only an item that still holds its request can be retried. A parked item waiting on something that clears by itself needs no button
export function canRetryDownload(item: DownloadedItem): boolean {
  const request = item.pendingRequest as DownloadRequest | undefined
  if (!request?.mediaId || !Array.isArray(request.files)) return false
  return item.status === 'error' || (item.status === 'queued' && item.reason != null && !SELF_RESUMING.has(item.reason))
}

// Failed items enqueue again with the files still missing, and parked ones get the reconcile the next foreground would run
export async function retryDownload(item: DownloadedItem): Promise<void> {
  if (!canRetryDownload(item)) throw new Error(translateStatic('downloads.retryUnavailable'))
  if (item.status === 'error') {
    await enqueueDownload(item.pendingRequest as DownloadRequest)
    return
  }
  await resumeIncompleteDownloads()
}

// Picks up downloads that stopped when the app was closed. Requests can be repeated safely
export async function resumeIncompleteDownloads(): Promise<void> {
  if (!isNativeApp()) return
  if (isNativeDownloaderAvailable()) {
    await reconcileNativeDownloads()
    void healSubtitlesInBackground().catch(() => {})
    return
  }
  await loadCatalog()
  for (const item of getOwnedSnapshot()) {
    if (item.status === 'queued' || item.status === 'downloading') {
      if (item.storageId === runningStorageId || queue.some((q) => q.storageId === item.storageId)) continue
      const request = item.pendingRequest as OwnedDownloadRequest | undefined
      if (request?.mediaId && Array.isArray(request.files)) {
        queue.push(request)
      } else {
        await updateItem(item, { status: 'error' })
      }
    }
  }
  void processQueue()
  void healSubtitlesInBackground().catch(() => {})
}

async function processQueue(): Promise<void> {
  if (running) return
  running = true
  try {
    while (queue.length > 0) {
      const request = queue.shift()!
      runningStorageId = request.storageId
      try {
        logNative(`download start: "${request.title}"`)
        await downloadItem(request)
        logNative(`download ready: "${request.title}"`)
        if (request.owner === getSessionScope()) notifyDownloadReady(request.title, request.mediaType)
      } catch (err) {
        if (err instanceof DownloadCancelledError) {
          // cancelDownload already flipped or removed the catalog entry
          cancelled.delete(request.storageId)
          logNative(`download cancelled: "${request.title}"`)
        } else {
          logNative(`download failed: "${request.title}": ${err}`)
          // The catalog write itself may be what failed
          await updateItem(request, {
            status: 'error',
            phase: undefined,
            reason: undefined,
            lastError: err instanceof Error ? err.message : String(err),
          }).catch(() => {})
          if (request.owner === getSessionScope()) notifyDownloadFailed(request.title)
        }
      }
    }
  } finally {
    running = false
    runningStorageId = null
  }
}

// Bounds every HTTP call here so a hung request fails the item into a retryable error instead of freezing the queue
const HTTP_TIMEOUT_MS = 30_000
const ARTWORK_TIMEOUT_MS = 30_000
// Transfers may take arbitrarily long, but must show some byte progress within this window
const TRANSFER_STALL_MS = 180_000

async function fetchQuiet<T>(path: string, owner: string): Promise<T | undefined> {
  try {
    const { data } = await api.get(path, { timeout: HTTP_TIMEOUT_MS, expectedSession: downloadSession(owner) })
    return data as T
  } catch {
    return undefined
  }
}

// Short, since a pass that cannot reach the server ends at its first request
const SUBTITLE_STATUS_TIMEOUT_MS = 10_000
// Matches the server's own limit for extracting one track
const SUBTITLE_PREPARING_BUDGET_MS = 30 * 60_000

type SubtitleOutcome = 'unreachable' | 'failed' | StoredSubtitles

function serverUnreachable(err: unknown): boolean {
  return apiErrorStatus(err) === undefined || !isServerRefusal(err)
}

// The status answer lists the text subtitles on the timeline of the delivered variant
async function fetchOfflineSubtitles(
  item: Pick<DownloadedItem, 'owner'>,
  file: DownloadedFile,
  stored: DownloadedSubtitle[],
): Promise<SubtitleOutcome> {
  const session = downloadSession(item.owner)
  let data: { subtitles?: unknown } | undefined
  try {
    data = (await api.get(`/downloads/status/${file.mediaFileId}${variantQuery(file)}`, {
      timeout: SUBTITLE_STATUS_TIMEOUT_MS, expectedSession: session, noCache: true,
    })).data
  } catch (err) {
    logNative(`subtitles of ${file.mediaFileId} wait for a later attempt: ${err}`)
    return serverUnreachable(err) ? 'unreachable' : 'failed'
  }
  const sources = parseServerSubtitles(data?.subtitles)
  if (!sources) return 'failed'
  return storeSubtitles(file.localPath, sources, {
    fetchText: async (url) => {
      const target = subtitleRequestUrl(session.baseURL, url)
      if (!target) throw new Error(`subtitle url outside the server: ${url}`)
      const response = await api.get(target, {
        timeout: HTTP_TIMEOUT_MS, expectedSession: session, noCache: true, responseType: 'text',
      })
      if (response.status === 202) throw new SubtitlePreparing(Number(response.headers?.['retry-after']) || 15)
      return response.data
    },
    write: async (path, text) => {
      await getFilesystem().writeFile({ path, data: text, directory: getDataDirectory(), encoding: 'utf8' as never, recursive: true })
    },
    remove: deleteFileQuiet,
  }, stored)
}

// False when the server could not be reached, which ends the pass without charging the file an attempt
async function healFileSubtitles(item: DownloadedItem, file: DownloadedFile): Promise<boolean> {
  const deadline = Date.now() + SUBTITLE_PREPARING_BUDGET_MS
  let stored = file.subtitles ?? []
  for (;;) {
    const outcome = await fetchOfflineSubtitles(item, file, stored)
    if (outcome === 'unreachable') return false
    const attempts = (file.subtitleAttempts ?? 0) + 1
    if (outcome === 'failed') {
      await updateItemFile(item, file.mediaFileId, { subtitlesRetryAt: Date.now() + subtitleRetryDelayMs(attempts), subtitleAttempts: attempts })
      return true
    }
    stored = outcome.subtitles
    const current = await getItem(item.mediaId, item.owner)
    if (current?.storageId !== item.storageId || !current.files.some((f) => f.mediaFileId === file.mediaFileId)) {
      for (const subtitle of stored) await deleteFileQuiet(subtitle.localPath)
      return true
    }
    if (outcome.missing === 0) {
      await updateItemFile(item, file.mediaFileId, { subtitles: stored, subtitlesRetryAt: undefined, subtitleAttempts: undefined })
      return true
    }
    const preparing = outcome.preparingSeconds !== undefined
    if (preparing && Date.now() < deadline) {
      const waitMs = Math.min(Math.max(outcome.preparingSeconds!, 5), 60) * 1000
      await updateItemFile(item, file.mediaFileId, { subtitles: stored, subtitlesRetryAt: Date.now() + waitMs })
      await new Promise((resolve) => setTimeout(resolve, waitMs))
      continue
    }
    // Time the server spends extracting says nothing against the track, so it costs no attempt
    await updateItemFile(item, file.mediaFileId, preparing
      ? { subtitles: stored, subtitlesRetryAt: Date.now() + subtitleRetryDelayMs(1) }
      : { subtitles: stored, subtitlesRetryAt: Date.now() + subtitleRetryDelayMs(attempts), subtitleAttempts: attempts })
    return true
  }
}

// Kids mode hides items the server would answer 404 for, so they wait until it ends
async function healSubtitles(): Promise<void> {
  for (const item of getCatalogSnapshot()) {
    if (isAudioType(item.mediaType)) continue
    for (const file of item.files) {
      if (!file.localPath || !subtitlesWanted(file, Date.now())) continue
      if (!(await healFileSubtitles(item, file))) return
    }
  }
}

// Detached from the reconcile and the completion that ask for it, one pass at a time
const healSubtitlesInBackground = serialCheck(healSubtitles)

async function ensureActive(request: OwnedDownloadRequest): Promise<void> {
  downloadSession(request.owner)
  const mediaId = request.mediaId
  if (cancelled.has(request.storageId)) throw new DownloadCancelledError()
  if ((await getItem(mediaId, request.owner))?.storageId !== request.storageId) throw new DownloadCancelledError()
}

async function downloadItem(request: OwnedDownloadRequest): Promise<void> {
  await ensureActive(request)
  await updateItem(request, { status: 'downloading', progress: 0 })

  // Media files come first because they are what the user asked for, the metadata tail is best-effort
  const existing = (await getItem(request.mediaId, request.owner))?.files ?? []
  const files: DownloadedFile[] = [...existing]
  const pending = request.files.filter((f) => !existing.some((e) => e.mediaFileId === f.mediaFileId))
  const total = pending.length
  let done = 0

  for (const file of pending) {
    await ensureActive(request)
    logNative(`download "${request.title}": file ${done + 1}/${total} preparing`)
    const reportProgress = (phaseProgress: number, phase: 'preparing' | 'transferring') => {
      void updateItemProgress(request, {
        progress: downloadPhasePercent(phaseProgress),
        currentFileIndex: done + 1,
        totalFiles: total,
        phase,
      }).catch(() => {})
    }
    reportProgress(0, 'preparing')
    const downloaded = await downloadMediaFile(file, request, reportProgress)
    files.push(downloaded)
    done++
    logNative(`download "${request.title}": file ${done}/${total} done`)
    await updateItem(request, { files: [...files] })
    void healSubtitlesInBackground().catch(() => {})
  }

  await finishItem(request, files)
}

// Every completion path runs the tail here, so the ensureActive guard keeps a racing cancel from resurrecting a removed item
async function finishItem(request: OwnedDownloadRequest, files: DownloadedFile[]): Promise<void> {
  await cacheMetadata(request)
  await cacheArtwork(request)
  await cacheStills(request)
  await ensureActive(request)
  await updateItem(request, { ...finishedPatch(), files })
}

async function cacheMetadata(request: OwnedDownloadRequest): Promise<void> {
  try {
    const detail = await fetchQuiet<unknown>(mediaApiPath(request.mediaType, request.mediaId), request.owner)
    const cast = await fetchQuiet<{ cast?: unknown[] }>(`/media/${request.mediaId}/cast`, request.owner)
    const patch: Partial<DownloadedItem> = {}
    if (isSeriesType(request.mediaType)) {
      const seasonsData = await fetchQuiet<
        Array<{ season_number: number }> | { seasons?: Array<{ season_number: number }> }
      >(`/tv/${request.mediaId}/seasons`, request.owner)
      const seasonList = Array.isArray(seasonsData) ? seasonsData : seasonsData?.seasons
      if (seasonList) {
        const stored = (await getItem(request.mediaId, request.owner))?.episodesBySeason ?? {}
        const episodesBySeason: Record<string, unknown[]> = {}
        for (const season of seasonList) {
          const eps = await fetchQuiet<unknown[] | { episodes?: unknown[] }>(
            `/tv/${request.mediaId}/seasons/${season.season_number}/episodes`, request.owner)
          const number = String(season.season_number)
          const episodeList = (Array.isArray(eps) ? eps : eps?.episodes) ?? stored[number]
          if (episodeList) episodesBySeason[number] = episodeList
        }
        patch.seasons = seasonList
        patch.episodesBySeason = episodesBySeason
      }
    }
    if (cast?.cast) patch.cast = cast.cast
    const media = detail as { certification_age?: unknown; library_id?: unknown } | undefined
    if (media) {
      patch.detail = media
      patch.certificationAge = typeof media.certification_age === 'number' ? media.certification_age : null
      if (!request.libraryId && typeof media.library_id === 'string') patch.libraryId = media.library_id
    }
    await updateItem(request, patch)
    logNative(`download "${request.title}": metadata cached`)
  } catch (err) {
    logNative(`download "${request.title}": metadata caching failed: ${err}`)
  }
}

async function cacheStills(request: OwnedDownloadRequest): Promise<void> {
  const withStills = request.files.filter((f) => f.stillUrl)
  if (withStills.length === 0) return
  try {
    const existing = (await getItem(request.mediaId, request.owner))?.stills ?? {}
    const stills: Record<string, string> = { ...existing }
    let added = 0
    for (const file of withStills) {
      if (stills[file.mediaFileId]) continue
      await ensureActive(request)
      const result = await downloadToFile(request.owner,
        resolveAssetUrl(file.stillUrl, undefined, undefined, 480),
        `${OFFLINE_ART_DIR}/${request.storageId}-${file.mediaFileId}-still`,
      )
      if (result) {
        stills[file.mediaFileId] = result.path
        added++
      }
    }
    if (added > 0) await updateItem(request, { stills })
    logNative(`download "${request.title}": ${added} episode still(s) cached`)
  } catch (err) {
    if (err instanceof DownloadCancelledError) throw err
    logNative(`download "${request.title}": still caching failed: ${err}`)
  }
}

async function cacheArtwork(request: OwnedDownloadRequest): Promise<void> {
  try {
    await ensureActive(request)
    const artwork: DownloadedItem['artwork'] = { ...((await getItem(request.mediaId, request.owner))?.artwork ?? {}) }
    if (!artwork.poster) {
      const poster = await downloadToFile(request.owner,
        resolveAssetUrl(request.posterUrl ?? undefined),
        `${OFFLINE_ART_DIR}/${request.storageId}-${request.mediaId}-poster`,
      )
      if (poster) artwork.poster = poster.path
    }
    if (!artwork.backdrop) {
      const backdrop = await downloadToFile(request.owner,
        resolveAssetUrl(request.backdropUrl ?? undefined),
        `${OFFLINE_ART_DIR}/${request.storageId}-${request.mediaId}-backdrop`,
      )
      if (backdrop) artwork.backdrop = backdrop.path
    }
    await updateItem(request, { artwork })
    logNative(`download "${request.title}": artwork done`)
  } catch (err) {
    if (err instanceof DownloadCancelledError) throw err
    logNative(`download "${request.title}": artwork failed: ${err}`)
  }
}

// Backfills artwork, detail and stills a failed tail left out, taking the cached detail payload when the remote art URLs are missing
export async function healOfflineItems(): Promise<void> {
  if (!isNativeApp()) return
  await loadCatalog()
  for (const item of getOwnedSnapshot()) {
    if (item.status !== 'ready') continue
    try {
      await healItem(item)
    } catch {
      continue
    }
  }
}

async function healItem(item: DownloadedItem): Promise<void> {
  const baseRequest: OwnedDownloadRequest = {
    owner: item.owner, storageId: item.storageId,
    mediaId: item.mediaId,
    mediaType: item.mediaType,
    title: item.title,
    libraryId: item.libraryId,
    libraryName: item.libraryName,
    files: [],
  }
  if (!item.detail) {
    await cacheMetadata(baseRequest)
  }
  const current = (await getItem(item.mediaId, item.owner)) ?? item
  const detail = current.detail as { poster_url?: string | null; backdrop_url?: string | null } | undefined
  const posterUrl = current.posterUrl ?? detail?.poster_url ?? undefined
  const backdropUrl = current.backdropUrl ?? detail?.backdrop_url ?? undefined
  if (posterUrl !== current.posterUrl || backdropUrl !== current.backdropUrl) {
    await updateItem(item, { posterUrl, backdropUrl })
  }
  if ((!current.artwork?.poster && posterUrl) || (!current.artwork?.backdrop && backdropUrl)) {
    await cacheArtwork({ ...baseRequest, posterUrl, backdropUrl })
  }
  if (isSeriesType(item.mediaType)) {
    const stills = current.stills ?? {}
    const missing: DownloadRequestFile[] = []
    for (const eps of Object.values(current.episodesBySeason ?? {})) {
      for (const ep of eps as Array<{ media_file_id?: string; still_url?: string }>) {
        if (
          ep.media_file_id &&
          ep.still_url &&
          !stills[ep.media_file_id] &&
          current.files.some((f) => f.mediaFileId === ep.media_file_id)
        ) {
          missing.push({ mediaFileId: ep.media_file_id, stillUrl: ep.still_url })
        }
      }
    }
    if (missing.length > 0) {
      await cacheStills({ ...baseRequest, files: missing })
    }
  }
}

async function downloadMediaFile(
  file: DownloadRequestFile,
  request: OwnedDownloadRequest,
  onProgress: (fraction: number, phase: 'preparing' | 'transferring') => void,
): Promise<DownloadedFile> {
  // The local file needs an extension the WebView's file server maps to the right Content-Type
  const container = await awaitDownloadReady({
    prepare: async () => (await api.post('/downloads/prepare', variantBody(file.mediaFileId, request), {
      timeout: HTTP_TIMEOUT_MS, expectedSession: downloadSession(request.owner),
    })).data,
    status: async () => (await api.get(`/downloads/status/${file.mediaFileId}${variantQuery(request)}`, {
      timeout: HTTP_TIMEOUT_MS, expectedSession: downloadSession(request.owner),
    })).data,
    checkActive: () => ensureActive(request),
    onProgress: (fraction) => onProgress(fraction, 'preparing'),
  })
  await ensureActive(request)
  logNative(`download transfer: ${file.mediaFileId}`)

  const localPath = `${OFFLINE_MEDIA_DIR}/${nativeJobId(request, file.mediaFileId)}.${container}`
  const url = `${getApiUrl()}/media-files/${file.mediaFileId}/download${variantQuery(request)}`
  const result = await downloadToFile(request.owner, url, localPath, (fraction) =>
    onProgress(fraction, 'transferring'),
  )
  if (!result) {
    throw new Error(`transfer failed for ${file.mediaFileId}`)
  }

  return buildDownloadedFile(file, request, {
    mediaFileId: file.mediaFileId,
    localPath: result.path,
    sizeBytes: result.sizeBytes,
    container,
    tracks: await fetchQuiet(`/media-files/${file.mediaFileId}/tracks`, request.owner),
  })
}

async function downloadToFile(
  owner: string,
  url: string | undefined,
  path: string,
  onProgress?: (fraction: number) => void,
): Promise<{ path: string; sizeBytes: number } | null> {
  if (!url) return null
  const session = downloadSession(owner)
  const Filesystem = getFilesystem()
  const Directory = getDataDirectory()

  // Unlike writeFile, downloadFile does not create the parent directories and fails with "open failed: ENOENT"
  const parentDir = path.split('/').slice(0, -1).join('/')
  if (parentDir) {
    try {
      await Filesystem.mkdir({ path: parentDir, directory: Directory, recursive: true })
    } catch {}
  }

  // downloadFile cannot be aborted, so a watchdog turns a silently hung transfer into a retryable failure
  let lastActivity = Date.now()
  let listener: { remove: () => Promise<void> } | undefined
  if (onProgress) {
    listener = await Filesystem.addListener('progress', (event) => {
      if (event.url === url && event.contentLength > 0) {
        lastActivity = Date.now()
        onProgress(event.bytes / event.contentLength)
      }
    })
  }
  let watchdogStop: () => void = () => {}
  const watchdog = new Promise<never>((_, reject) => {
    const check = () => {
      const budget = onProgress ? TRANSFER_STALL_MS : ARTWORK_TIMEOUT_MS
      const idle = Date.now() - lastActivity
      if (idle >= budget) {
        reject(new Error(`transfer stalled (no progress for ${Math.round(idle / 1000)}s)`))
        return
      }
      timer = setTimeout(check, 5000)
    }
    let timer = setTimeout(check, 5000)
    watchdogStop = () => clearTimeout(timer)
  })
  try {
    const serverAsset = url.startsWith(session.baseURL.replace(/\/api\/?$/, '') + '/')
    const token = serverAsset ? session.token : null
    const deviceId = serverAsset ? getDeviceId() : null
    const transfer = Filesystem.downloadFile({
      url,
      path,
      directory: Directory,
      recursive: true,
      progress: Boolean(onProgress),
      headers: {
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(deviceId ? { 'X-Matinee-Device': deviceId } : {}),
      },
    })
    // When the watchdog wins, the still-running native call must not settle as an unhandled rejection
    transfer.catch(() => {})
    await Promise.race([transfer, watchdog])
    const stat = await Filesystem.stat({ path, directory: Directory })
    return { path, sizeBytes: Number(stat.size) || 0 }
  } catch (err) {
    logNative(`download transfer failed: ${err}`)
    return null
  } finally {
    watchdogStop()
    await listener?.remove()
  }
}

export async function removeDownload(item: Pick<DownloadedItem, 'mediaId' | 'owner' | 'storageId'>): Promise<void> {
  await cancelDownload(item)
  await deleteItem(item)
}

let nativeListenersReady = false

// Contexts come from the catalog's pendingRequest rather than module state, so events after an app restart still resolve
async function initNativeDownloadListeners(): Promise<void> {
  if (nativeListenersReady || !isNativeDownloaderAvailable()) return
  nativeListenersReady = true
  await BackgroundDownloader.addListener('downloadProgress', (event) => {
    void handleNativeProgress(event).catch(() => {})
  })
  await BackgroundDownloader.addListener('downloadCompleted', (event) => {
    void handleNativeCompleted(event).catch((err) => logNative(`native completed handler failed: ${err}`))
  })
  await BackgroundDownloader.addListener('downloadFailed', (event) => {
    void handleNativeFailed(event).catch(() => {})
  })
  await BackgroundDownloader.addListener('downloadCancelled', (event) => {
    void handleNativeCancelled(event.id, event.retryable).catch(() => {})
  })
  await BackgroundDownloader.addListener('openDownloads', () => {
    // Routed by OfflineProvider, which owns a router instance
    window.dispatchEvent(new CustomEvent('matinee:open-downloads'))
  })
  if (Capacitor.getPlatform() === 'ios') {
    // iOS has no foreground-service notification, its done-notification routes through LocalNotifications
    await registerDownloadNotificationTapRoute()
  }
}

function requestContext(
  item: DownloadedItem | undefined,
  fileId: string,
): { request: OwnedDownloadRequest; file: DownloadRequestFile } | null {
  const request = item?.pendingRequest as OwnedDownloadRequest | undefined
  if (!request?.files) return null
  const file = request.files.find((f) => nativeJobId(request, f.mediaFileId) === fileId)
  if (!file) return null
  return { request, file }
}

// User cancel mid-start is not a failure
async function handleNativeStartFailure(request: OwnedDownloadRequest, err: unknown): Promise<void> {
  if (err instanceof DownloadCancelledError) {
    cancelled.delete(request.storageId)
    logNative(`download cancelled: "${request.title}"`)
    return
  }
  logNative(`native download start failed: "${request.title}": ${err}`)
  await updateItem(request, {
    status: 'error',
    phase: undefined,
    reason: undefined,
    lastError: err instanceof Error ? err.message : String(err),
  }).catch(() => {})
  if (request.owner === getSessionScope()) notifyDownloadFailed(request.title)
}

// Headers only live in native memory, so a job restored after process death gets them from here
function nativeHeaders(owner: string): Record<string, string> {
  const token = downloadSession(owner).token
  const headers: Record<string, string> = token ? { Authorization: `Bearer ${token}` } : {}
  const deviceId = getDeviceId()
  if (deviceId) headers['X-Matinee-Device'] = deviceId
  return headers
}

// Native workers prepare each file when they reach it, so an album does not reserve the server's entire render queue
async function startNativeItemDownload(
  request: OwnedDownloadRequest,
  opts: { refreshTail?: boolean } = {},
): Promise<void> {
  await initNativeDownloadListeners()
  await requestNotificationPermissionOnce()
  await ensureActive(request)
  await ensureCarSessionContext(getAuthToken())
  await ensureActive(request)
  // Stays 'queued' until the native worker reaches this item, or every enqueued item reads "downloading 0%"
  await updateItem(request, { status: 'queued', progress: 0, lastError: undefined, reason: undefined })

  const destDir = await getAbsoluteMediaDir()
  if (!destDir) throw new Error('offline storage unavailable')
  const headers = nativeHeaders(request.owner)

  const existing = (await getItem(request.mediaId, request.owner))?.files ?? []
  const pending = request.files.filter((f) => !existing.some((e) => e.mediaFileId === f.mediaFileId))
  if (pending.length === 0) {
    await finishItem(request, existing)
    logNative(`download ready: "${request.title}" (all files already present)`)
    if (request.owner === getSessionScope()) notifyDownloadReady(request.title, request.mediaType)
    return
  }

  for (const file of pending) {
    await ensureActive(request)
    if (file.tracks === undefined) {
      file.tracks = await fetchQuiet(`/media-files/${file.mediaFileId}/tracks`, request.owner)
    }
  }
  await ensureActive(request)
  // The track-enriched request has to survive an app restart for completion and reconcile to read
  await updateItem(request, { pendingRequest: request })

  const jobs: NativeDownloadJob[] = pending.map((file, i) => ({
    id: nativeJobId(request, file.mediaFileId),
    owner: request.owner,
    mediaId: request.mediaId,
    itemTitle: request.title,
    fileIndex: i + 1,
    totalFiles: pending.length,
    statusUrl: `${getApiUrl()}/downloads/status/${file.mediaFileId}${variantQuery(request)}`,
    downloadUrl: `${getApiUrl()}/media-files/${file.mediaFileId}/download${variantQuery(request)}`,
    cancelUrl: `${getApiUrl()}/downloads/cancel`,
    cancelBody: JSON.stringify(variantBody(file.mediaFileId, request)),
    prepareUrl: `${getApiUrl()}/downloads/prepare`,
    prepareBody: JSON.stringify(variantBody(file.mediaFileId, request)),
    headers,
    destDir,
    container: 'mp4',
    needsPolling: true,
  }))
  await ensureActive(request)
  const started = await BackgroundDownloader.enqueue({ jobs })
  if (request.owner !== getSessionScope()) {
    await Promise.all(jobs.map((job) => BackgroundDownloader.cancel({ id: job.id, keepPartial: true }).catch(() => {})))
    throw new DownloadCancelledError()
  }
  logNative(`native download ${started?.deferred ? 'deferred to the next foreground' : 'enqueued'}: "${request.title}" ${jobs.length} file(s)`)

  // Reconciliation re-enqueues skip the tail so an interrupted item does not re-fetch on every resume
  const item = await getItem(request.mediaId, request.owner)
  if (opts.refreshTail !== false || !item?.detail) {
    await cacheMetadata(request)
  }
  if (opts.refreshTail !== false || (!item?.artwork.poster && !item?.artwork.backdrop)) {
    await cacheArtwork(request)
  }
  await cacheStills(request)
}

async function acknowledgeNativeJob(id: string): Promise<void> {
  try { await BackgroundDownloader.acknowledge({ ids: [id] }) }
  catch (err) { logNative(`native acknowledgement will retry ${id}: ${err}`) }
}

// Interrupted jobs keep their partial transfer, and the item waits queued with its reason for the next foreground reconcile
async function parkNativeJob(fileId: string, reason: DownloadFailureReason): Promise<void> {
  const item = nativeItem(fileId)
  if (item && (item.status === 'downloading' || item.status === 'queued')) {
    await updateItem(item, { status: 'queued', phase: undefined, reason })
  }
  await acknowledgeNativeJob(fileId)
}

async function handleNativeCancelled(fileId: string, retryable = false): Promise<void> {
  if (retryable) {
    await parkNativeJob(fileId, 'interrupted')
    return
  }
  const item = nativeItem(fileId)
  if (item && item.owner === getSessionScope() && (item.status === 'queued' || item.status === 'downloading')) {
    cancelled.add(item.storageId)
    logNative(`native download cancelled: ${fileId} ("${item.title}")`)
    if (item.files.length > 0) {
      await updateItem(item, finishedPatch())
    } else {
      await deleteItem(item)
    }
  }
  await acknowledgeNativeJob(fileId)
}

async function handleNativeProgress(event: DownloadProgressEvent): Promise<void> {
  const item = nativeItem(event.id)
  const ctx = item ? requestContext(item, event.id) : null
  if (!item || !ctx) return
  if (item.status === 'queued') {
    await updateItem(item, { status: 'downloading', reason: undefined })
  }
  const index = ctx.request.files.findIndex((f) => nativeJobId(item, f.mediaFileId) === event.id)
  await updateItemProgress(item, {
    progress: downloadPhasePercent(event.progress),
    currentFileIndex: index >= 0 ? index + 1 : undefined,
    totalFiles: ctx.request.files.length,
    phase: event.phase,
  })
}

// Live plugin events can race a reconcile for the same completion, and the getItem and updateItem pair below is not atomic
let completionChain: Promise<void> = Promise.resolve()

function handleNativeCompleted(event: DownloadCompletedEvent): Promise<void> {
  const next = completionChain.catch(() => {}).then(() => applyNativeCompletion(event))
  completionChain = next
  return next
}

async function applyNativeCompletion(event: DownloadCompletedEvent): Promise<void> {
  const item = nativeItem(event.id)
  if (!item) {
    await acknowledgeNativeJob(event.id)
    return
  }
  if (item.files.some((f) => nativeJobId(item, f.mediaFileId) === event.id)) {
    await updateItem(item, { files: item.files })
    await acknowledgeNativeJob(event.id)
    return
  }
  const ctx = requestContext(item, event.id)
  if (!ctx) return
  const request = ctx.request
  const container = event.container || 'mp4'
  const finalName = event.finalPath ? event.finalPath.split('/').pop() : undefined
  const localPath = `${OFFLINE_MEDIA_DIR}/${finalName || `${event.id}.${container}`}`
  const downloaded = buildDownloadedFile(ctx?.file, ctx?.request, {
    mediaFileId: ctx.file.mediaFileId,
    localPath,
    sizeBytes: event.sizeBytes,
    container,
    tracks: ctx.file.tracks ?? (await fetchQuiet(`/media-files/${ctx.file.mediaFileId}/tracks`, request.owner)),
  })
  const files = [...item.files, downloaded]
  await updateItem(item, { files })
  await acknowledgeNativeJob(event.id)
  void healSubtitlesInBackground().catch(() => {})
  logNative(`native download done: ${event.id} ("${item.title}")`)

  const remaining = (ctx?.request.files ?? []).filter(
    (f) => !files.some((e) => e.mediaFileId === f.mediaFileId),
  )
  if (ctx && remaining.length === 0) {
    await updateItem(item, { ...finishedPatch(), files })
    logNative(`download ready: "${item.title}"`)
    if (item.owner === getSessionScope()) notifyDownloadReady(item.title, item.mediaType)
  }
}

async function handleNativeFailed(event: DownloadFailedEvent): Promise<void> {
  const item = nativeItem(event.id)
  if (!item || item.status === 'ready') {
    await acknowledgeNativeJob(event.id)
    return
  }
  if (event.retryable) {
    logNative(`native download interrupted: ${event.id}: ${event.reason ?? ''} ${event.error}`)
    await parkNativeJob(event.id, event.reason ?? 'interrupted')
    return
  }
  logNative(`native download failed: ${event.id}: ${event.reason ?? ''} ${event.error}`)
  // pendingRequest stays on the item so a retry re-enqueues only the missing files as a Range resume
  await updateItem(item, {
    status: 'error',
    phase: undefined,
    reason: event.reason,
    lastError: event.error,
  })
  await acknowledgeNativeJob(event.id)
  if (item.owner === getSessionScope()) notifyDownloadFailed(item.title)
}

// Applies terminal jobs the WebView missed, re-enqueues interrupted items as a Range resume and finishes cut-short tails
async function reconcileNativeDownloads(): Promise<void> {
  await initNativeDownloadListeners()
  await loadCatalog()
  let jobs: NativeJobState[] = []
  try {
    const state = await BackgroundDownloader.getState()
    jobs = state.jobs ?? []
  } catch (err) {
    logNative(`native getState failed: ${err}`)
  }

  for (const job of jobs) {
    const item = nativeItem(job.id)
    if (!item) {
      if (['completed', 'failed', 'cancelled'].includes(job.state)) {
        await acknowledgeNativeJob(job.id)
      } else {
        await BackgroundDownloader.cancel({ id: job.id, keepPartial: true }).catch(() => {})
      }
      continue
    }
    if (item.owner !== getSessionScope() && !['completed', 'failed', 'cancelled'].includes(job.state)) {
      await BackgroundDownloader.cancel({ id: job.id, keepPartial: true }).catch(() => {})
      continue
    }
    try {
      switch (job.state) {
        case 'completed':
          await handleNativeCompleted({
            id: job.id,
            mediaId: job.mediaId,
            finalPath: job.finalPath ?? '',
            sizeBytes: job.sizeBytes,
            container: job.container,
          })
          break
        case 'cancelled':
          await handleNativeCancelled(job.id, job.retryable)
          break
        case 'failed':
          await handleNativeFailed({
            id: job.id,
            mediaId: job.mediaId,
            error: job.error ?? 'download failed',
            reason: job.reason,
            retryable: job.retryable,
          })
          break
        default:
          // Native waits out a retryable failure by itself, and the item shows why it is waiting
          if (item.owner === getSessionScope() && item.reason !== job.reason && (item.status === 'queued' || job.reason)) {
            await updateItem(item, job.reason ? { status: 'queued', phase: undefined, reason: job.reason } : { reason: undefined })
          }
          break
      }
    } catch (err) {
      logNative(`native reconciliation will retry ${job.id}: ${err}`)
    }
  }

  const owner = getSessionScope()
  if (owner && jobs.some((j) => j.owner === owner && !['completed', 'failed', 'cancelled'].includes(j.state))) {
    try {
      const refreshed = await BackgroundDownloader.refreshHeaders({ owner, headers: nativeHeaders(owner) })
      if (refreshed?.deferred) logNative('native downloads stay deferred until the next foreground')
    } catch (err) {
      logNative(`native header refresh failed: ${err}`)
    }
  }

  const active = new Set(
    jobs
      .filter(
        (j) =>
          j.state === 'queued' ||
          j.state === 'preparing' ||
          j.state === 'transferring' ||
          j.state === 'deferred',
      )
      .map((j) => j.id),
  )
  for (const item of getOwnedSnapshot()) {
    if (item.status !== 'queued' && item.status !== 'downloading') continue
    const request = item.pendingRequest as OwnedDownloadRequest | undefined
    if (!request?.mediaId || !Array.isArray(request.files)) {
      await updateItem(item, { status: 'error' })
      continue
    }
    const missing = request.files.filter(
      (f) => !item.files.some((e) => e.mediaFileId === f.mediaFileId),
    )
    if (missing.length === 0) {
      // All files landed but the finishing tail was interrupted
      await finishItem(request, item.files).catch((err) => {
        if (!(err instanceof DownloadCancelledError)) throw err
      })
      continue
    }
    if (missing.some((f) => active.has(nativeJobId(item, f.mediaFileId)))) continue
    cancelled.delete(item.storageId)
    logNative(`native reconcile: re-enqueueing "${item.title}" (${missing.length} file(s) left)`)
    void startNativeItemDownload(request, { refreshTail: false }).catch((err) =>
      handleNativeStartFailure(request, err),
    )
  }
}
