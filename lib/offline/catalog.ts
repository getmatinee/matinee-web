// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Catalog of downloaded media, one JSON document loaded into memory once and written back on every change

import { getSessionScope } from '@/lib/api'
import { isNativeApp } from '@/lib/runtimeConfig'
import { deleteFileQuiet, readJsonFile, writeJsonFile, getFilesystem, getDataDirectory, OFFLINE_DIR } from '@/lib/native/capacitor'
import { logNative } from '@/lib/native/debugLog'
import { progressScope } from '@/lib/offline/progressQueueCore'
import { getKidsPolicy, kidsAllowsMedia, kidsPolicyVersion, subscribeKidsPolicy, type KidsPolicy } from '@/lib/offline/kidsPolicy'
import type { DownloadFailureReason } from '@/lib/native/backgroundDownloader'

const CATALOG_PATH = `${OFFLINE_DIR}/catalog.json`

export interface DownloadedSubtitle {
  language: string
  title: string
  forced: boolean
  default: boolean
  localPath: string
  sizeBytes?: number
}

// Undefined subtitles have never been fetched. subtitlesRetryAt in epoch milliseconds is set while listed tracks are still missing
export interface DownloadedFile {
  mediaFileId: string
  localPath: string
  sizeBytes: number
  container: string
  durationSeconds?: number
  title?: string
  artist?: string
  episodeId?: string
  seasonNumber?: number
  episodeNumber?: number
  trackNumber?: number
  tracks?: unknown
  maxHeight?: number
  audioLang?: string
  audioKbps?: number
  subtitles?: DownloadedSubtitle[]
  subtitlesRetryAt?: number
  subtitleAttempts?: number
}

// Null certificationAge means the server knows of none. Estimate covers the files that were missing when the download was queued
export interface DownloadedItem {
  owner: string
  storageId: string
  mediaId: string
  mediaType: string
  title: string
  libraryId?: string
  libraryName?: string
  certificationAge?: number | null
  posterUrl?: string
  backdropUrl?: string
  detail?: unknown
  seasons?: unknown[]
  episodesBySeason?: Record<string, unknown[]>
  cast?: unknown[]
  files: DownloadedFile[]
  artwork: { poster?: string; backdrop?: string }
  stills?: Record<string, string>
  status: 'queued' | 'downloading' | 'ready' | 'error'
  progress: number
  currentFileIndex?: number
  totalFiles?: number
  phase?: 'preparing' | 'transferring'
  lastError?: string
  reason?: DownloadFailureReason
  estimate?: { bytes: number; fileIds: string[] }
  downloadedAt: string
  serverUrl: string
  pendingRequest?: unknown
}

interface CatalogDocument {
  items: DownloadedItem[]
}

let catalog: CatalogDocument | null = null
let loadPromise: Promise<CatalogDocument> | null = null
let reloadRequired = false
const listeners = new Set<() => void>()

function notify() {
  listeners.forEach((fn) => {
    try {
      fn()
    } catch (err) {
      logNative(`catalog subscriber threw: ${err}`)
    }
  })
}

// Progress ticks come many times a second and each notification re-renders every subscriber, so persisting transitions flush at once
const NOTIFY_THROTTLE_MS = 300
let throttleTimer: ReturnType<typeof setTimeout> | null = null
let lastNotifyAt = 0

function scheduleNotify() {
  const now = Date.now()
  if (now - lastNotifyAt >= NOTIFY_THROTTLE_MS) {
    lastNotifyAt = now
    notify()
    return
  }
  if (throttleTimer) return
  throttleTimer = setTimeout(() => {
    throttleTimer = null
    lastNotifyAt = Date.now()
    notify()
  }, NOTIFY_THROTTLE_MS - (now - lastNotifyAt))
}

function flushNotify() {
  if (throttleTimer) {
    clearTimeout(throttleTimer)
    throttleTimer = null
  }
  lastNotifyAt = Date.now()
  notify()
}

subscribeKidsPolicy(() => flushNotify())

export function subscribeCatalog(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}


function validItem(value: unknown): value is DownloadedItem {
  if (!value || typeof value !== 'object') return false
  const item = value as DownloadedItem
  return typeof item.mediaId === 'string' && typeof item.title === 'string' && typeof item.mediaType === 'string' &&
    Array.isArray(item.files) && item.files.every((file) => file && typeof file.mediaFileId === 'string' &&
      typeof file.localPath === 'string' && Number.isFinite(file.sizeBytes) && file.sizeBytes >= 0) &&
    item.artwork != null && typeof item.artwork === 'object' && !Array.isArray(item.artwork) &&
    ['queued', 'downloading', 'ready', 'error'].includes(item.status)
}

// Includes records of signed-out accounts, which persistence and storage maintenance still need
export function getStoredItems(): DownloadedItem[] {
  return catalog?.items ?? []
}

async function loadDocument(): Promise<CatalogDocument> {
  if (catalog && !reloadRequired) return catalog
  if (!loadPromise) {
    loadPromise = (async () => {
      let stored: CatalogDocument | null = null
      let damaged = false
      try {
        stored = isNativeApp() ? await readJsonFile<CatalogDocument>(CATALOG_PATH) : null
      } catch (error) {
        if (!(error instanceof SyntaxError)) throw error
        damaged = true
      }
      const items = Array.isArray(stored?.items) ? stored.items.filter(validItem) : []
      damaged ||= stored != null && (!Array.isArray(stored.items) || items.length !== stored.items.length)
      if (damaged && isNativeApp()) {
        await getFilesystem().copy({ from: CATALOG_PATH, to: CATALOG_PATH + '.corrupt', directory: getDataDirectory() })
        logNative('Recovered readable offline catalog entries. The damaged document is saved beside the catalog')
      }
      const next = { items }
      if ((!stored || damaged) && isNativeApp()) await writeJsonFile(CATALOG_PATH, next)
      catalog = next
      reloadRequired = false
      return catalog
    })().catch((error) => { loadPromise = null; throw error })
  }
  return loadPromise
}

export async function loadCatalog(): Promise<CatalogDocument> {
  await loadDocument()
  flushNotify()
  return { items: getCatalogSnapshot() }
}

// Items cached before the certification was stored on the item still carry it in their detail payload
function downloadedItemAllowed(item: DownloadedItem, policy: KidsPolicy | null): boolean {
  const detail = (item.detail ?? {}) as { certification_age?: unknown; library_id?: unknown }
  const certificationAge = item.certificationAge !== undefined
    ? item.certificationAge
    : typeof detail.certification_age === 'number' ? detail.certification_age : null
  const libraryId = item.libraryId ?? (typeof detail.library_id === 'string' ? detail.library_id : null)
  return kidsAllowsMedia(policy, { mediaType: item.mediaType, libraryId, certificationAge })
}

let snapshotOwner: string | null = null
let snapshotSource: DownloadedItem[] | undefined
let snapshotPolicy: string | null | undefined
let snapshot: DownloadedItem[] = []

// What the signed-in account may see right now, so kids mode hides what it would refuse online
export function getCatalogSnapshot(): DownloadedItem[] {
  const owner = getSessionScope()
  const policyVersion = kidsPolicyVersion()
  if (owner !== snapshotOwner || catalog?.items !== snapshotSource || policyVersion !== snapshotPolicy) {
    snapshotOwner = owner
    snapshotSource = catalog?.items
    snapshotPolicy = policyVersion
    const policy = getKidsPolicy(owner)
    snapshot = owner ? (catalog?.items ?? []).filter((item) => item.owner === owner && downloadedItemAllowed(item, policy)) : []
  }
  return snapshot
}

// Every download of the signed-in account whatever kids mode hides, for resuming and repairing them
export function getOwnedSnapshot(): DownloadedItem[] {
  const owner = getSessionScope()
  return owner ? (catalog?.items ?? []).filter((item) => item.owner === owner) : []
}

// Each update starts from the preceding durable catalog
let writeChain: Promise<void> = Promise.resolve()

async function commit(update: (items: DownloadedItem[]) => DownloadedItem[]) {
  const write = writeChain
    .catch(() => {})
    .then(async () => {
      const doc = await loadDocument()
      const next = { items: update(doc.items) }
      await writeJsonFile(CATALOG_PATH, next)
      catalog = next
    })
  writeChain = write.catch(() => {})
  try {
    await write
  } catch (err) {
    reloadRequired = true
    loadPromise = null
    logNative(`catalog write failed: ${err}`)
    throw err
  }
  flushNotify()
}

export async function getItem(mediaId: string, owner = getSessionScope()): Promise<DownloadedItem | undefined> {
  const doc = await loadDocument()
  return doc.items.find((item) => item.mediaId === mediaId && item.owner === owner)
}

export function getItemSnapshot(mediaId: string): DownloadedItem | undefined {
  return getCatalogSnapshot().find((item) => item.mediaId === mediaId)
}

// Files join their item only once complete, so a series still queued or failed keeps its finished episodes playable
export function getLocalFileSnapshot(mediaFileId: string): { item: DownloadedItem; file: DownloadedFile } | undefined {
  for (const item of getCatalogSnapshot()) {
    const file = item.files.find((f) => f.mediaFileId === mediaFileId && f.localPath)
    if (file) return { item, file }
  }
  return undefined
}

interface StoredEpisode {
  id?: string
  media_file_id?: string | null
}

interface StoredSeason {
  season_number: number
  episodes?: StoredEpisode[]
}

// The server may have replaced a file after its download, so the episode points at the copy on the device. Two copies leave it undecided
function withDownloadedFile(episode: StoredEpisode, files: DownloadedFile[]): StoredEpisode {
  if (!episode.id || files.some((file) => file.mediaFileId === episode.media_file_id)) return episode
  const copies = files.filter((file) => file.episodeId === episode.id && file.localPath)
  return copies.length === 1 ? { ...episode, media_file_id: copies[0].mediaFileId } : episode
}

export function offlineSeasons(item: DownloadedItem): StoredSeason[] {
  const detail = item.detail as { seasons?: StoredSeason[] } | undefined
  const seasons = detail?.seasons ?? (item.seasons as StoredSeason[] | undefined) ?? []
  return seasons.map((season) => {
    const episodes = season.episodes ?? (item.episodesBySeason?.[String(season.season_number)] as StoredEpisode[] | undefined) ?? []
    return { ...season, episodes: episodes.map((episode) => withDownloadedFile(episode, item.files)) }
  })
}

export async function upsertItem(item: DownloadedItem): Promise<void> {
  await commit((items) => {
    const found = items.some((existing) => existing.mediaId === item.mediaId && existing.owner === item.owner)
    return found ? items.map((existing) => existing.mediaId === item.mediaId && existing.owner === item.owner
      ? { ...item, files: keepSubtitleState(existing.files, item.files) } : existing) : [...items, item]
  })
}

export async function updateItem({ mediaId, owner, storageId }: Pick<DownloadedItem, 'mediaId' | 'owner' | 'storageId'>, patch: Partial<DownloadedItem>): Promise<void> {
  await commit((items) => items.map((item) => item.mediaId === mediaId && item.owner === owner && item.storageId === storageId
    ? { ...item, ...patch, ...(patch.files ? { files: keepSubtitleState(item.files, patch.files) } : {}), owner, storageId: item.storageId } : item))
}

// Download pipelines write the file list from their own copy, which must not undo subtitles fetched for a finished file meanwhile
export function keepSubtitleState(current: DownloadedFile[], next: DownloadedFile[]): DownloadedFile[] {
  return next.map((file) => {
    if (file.subtitles !== undefined || file.subtitlesRetryAt !== undefined) return file
    const known = current.find((entry) => entry.mediaFileId === file.mediaFileId && entry.localPath === file.localPath)
    if (!known || (known.subtitles === undefined && known.subtitlesRetryAt === undefined)) return file
    return { ...file, subtitles: known.subtitles, subtitlesRetryAt: known.subtitlesRetryAt, subtitleAttempts: known.subtitleAttempts }
  })
}

// Memory only with a throttled notification, and the item is spread so untouched nested refs stay stable for selectors
export async function updateItemProgress(
  { mediaId, owner, storageId }: Pick<DownloadedItem, 'mediaId' | 'owner' | 'storageId'>,
  patch: Pick<DownloadedItem, 'progress'> & Partial<Pick<DownloadedItem, 'currentFileIndex' | 'totalFiles' | 'phase'>>,
): Promise<void> {
  const doc = await loadDocument()
  const idx = doc.items.findIndex((existing) => existing.mediaId === mediaId && existing.owner === owner && existing.storageId === storageId)
  if (idx < 0) return
  const current = doc.items[idx]
  // Late ticks from a transfer that outlived a cancel or completion must not touch the finished item
  if (current.status !== 'queued' && current.status !== 'downloading') return
  if (
    current.progress === patch.progress &&
    (patch.currentFileIndex === undefined || current.currentFileIndex === patch.currentFileIndex) &&
    (patch.totalFiles === undefined || current.totalFiles === patch.totalFiles) &&
    (patch.phase === undefined || current.phase === patch.phase)
  ) {
    return
  }
  doc.items = doc.items.map((item, index) => index === idx ? { ...current, ...patch } : item)
  scheduleNotify()
}

// Patches one file entry inside the catalog write, so concurrent completions of sibling files keep their own entries
export async function updateItemFile(
  { mediaId, owner, storageId }: Pick<DownloadedItem, 'mediaId' | 'owner' | 'storageId'>,
  mediaFileId: string,
  patch: Partial<DownloadedFile>,
): Promise<void> {
  await commit((items) => items.map((item) => item.mediaId === mediaId && item.owner === owner && item.storageId === storageId
    ? { ...item, files: item.files.map((file) => file.mediaFileId === mediaFileId ? { ...file, ...patch } : file) } : item))
}

export function itemLocalPaths(item: DownloadedItem): string[] {
  return [
    ...item.files.flatMap((file) => [file.localPath, ...(file.subtitles ?? []).map((subtitle) => subtitle.localPath)]),
    ...Object.values(item.artwork),
    ...Object.values(item.stills ?? {}),
  ].filter((path): path is string => Boolean(path))
}

// Subtitle files count too, though artwork stays out since it is not what the user chose to download
export function itemSizeBytes(item: DownloadedItem): number {
  return item.files.reduce((sum, file) => sum + (file.sizeBytes || 0) +
    (file.subtitles ?? []).reduce((subtotal, subtitle) => subtotal + (subtitle.sizeBytes || 0), 0), 0)
}

export async function deleteItem({ mediaId, owner, storageId }: Pick<DownloadedItem, 'mediaId' | 'owner' | 'storageId'>): Promise<void> {
  let item: DownloadedItem | undefined
  await commit((items) => {
    item = items.find((existing) => existing.mediaId === mediaId && existing.owner === owner && existing.storageId === storageId)
    return items.filter((existing) => existing !== item)
  })
  if (!item) return
  for (const path of itemLocalPaths(item)) await deleteFileQuiet(path)
}

export function hasDownloadOwner(item: DownloadedItem): boolean {
  try {
    const owner = JSON.parse(item.owner)
    return Array.isArray(owner) && owner.length === 2 && typeof owner[0] === 'string' && typeof owner[1] === 'string' &&
      progressScope(owner[0], owner[1]) === item.owner
  } catch { return false }
}

export async function discardUnassignedItems(remainingPaths: ReadonlySet<string>): Promise<void> {
  await commit((items) => items.filter((item) => hasDownloadOwner(item) ||
    itemLocalPaths(item).some((path) => remainingPaths.has(path))))
}
