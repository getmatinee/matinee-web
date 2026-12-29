// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Text subtitles of a downloaded video, fetched as WebVTT files that sit next to the video

import type { DownloadedFile, DownloadedSubtitle } from '@/lib/offline/catalog'

export interface ServerSubtitle {
  index: number
  language: string
  title: string
  forced: boolean
  default: boolean
  url: string
}

export interface SubtitleStore {
  fetchText: (url: string) => Promise<string>
  write: (path: string, text: string) => Promise<void>
  remove: (path: string) => Promise<void>
}

// Null when the server sent no list, which leaves the file to a later attempt
export function parseServerSubtitles(value: unknown): ServerSubtitle[] | null {
  if (!Array.isArray(value)) return null
  const seen = new Set<number>()
  const out: ServerSubtitle[] = []
  for (const entry of value) {
    if (!entry || typeof entry !== 'object') continue
    const track = entry as Record<string, unknown>
    const index = track.index
    if (typeof index !== 'number' || !Number.isInteger(index) || index < 0 || seen.has(index)) continue
    if (typeof track.url !== 'string' || !track.url) continue
    seen.add(index)
    out.push({
      index,
      language: typeof track.language === 'string' ? track.language : '',
      title: typeof track.title === 'string' ? track.title : '',
      forced: track.forced === true,
      default: track.default === true,
      url: track.url,
    })
  }
  return out
}

export function subtitleLocalPath(videoPath: string, index: number): string {
  const slash = videoPath.lastIndexOf('/')
  const dot = videoPath.lastIndexOf('.')
  const base = dot > slash + 1 ? videoPath.slice(0, dot) : videoPath
  return `${base}.${index}.vtt`
}

// Server URLs are rooted at /api like every other path the server hands out. Anything on another host is refused since it would receive the bearer token
export function subtitleRequestUrl(apiUrl: string, url: string): string | null {
  const api = apiUrl.replace(/\/+$/, '')
  const origin = api.replace(/\/api$/, '')
  if (/^https?:\/\//i.test(url)) return url.startsWith(origin + '/') ? url : null
  if (!url.startsWith('/')) return null
  return url === '/api' || url.startsWith('/api/') ? origin + url : api + url
}

export function isWebVTT(text: unknown): text is string {
  return typeof text === 'string' && /^\uFEFF?WEBVTT(?:[ \t\r\n]|$)/.test(text)
}

// Thrown by a fetch the server answered with 202 because its background extraction still runs
export class SubtitlePreparing extends Error {
  retryAfterSeconds: number

  constructor(retryAfterSeconds: number) {
    super('subtitle is still being prepared')
    this.retryAfterSeconds = retryAfterSeconds
  }
}

// Missing counts the listed tracks that did not land, and preparingSeconds is the shortest wait a still running extraction asked for
export interface StoredSubtitles {
  subtitles: DownloadedSubtitle[]
  missing: number
  preparingSeconds?: number
}

// Each track lands on its own, so one that fails never costs the others. Stored ones are kept while their label still matches the list
export async function storeSubtitles(
  videoPath: string,
  sources: ServerSubtitle[],
  store: SubtitleStore,
  stored: DownloadedSubtitle[] = [],
): Promise<StoredSubtitles> {
  const subtitles: DownloadedSubtitle[] = []
  let missing = 0
  let preparingSeconds: number | undefined
  for (const source of sources) {
    const localPath = subtitleLocalPath(videoPath, source.index)
    const kept = stored.find((subtitle) => subtitle.localPath === localPath &&
      subtitle.language === source.language && subtitle.title === source.title && subtitle.forced === source.forced)
    if (kept) {
      subtitles.push({ ...kept, default: source.default })
      continue
    }
    try {
      const text = await store.fetchText(source.url)
      if (!isWebVTT(text)) throw new Error(`subtitle ${source.index} is not WebVTT`)
      await store.write(localPath, text)
      subtitles.push({
        language: source.language,
        title: source.title,
        forced: source.forced,
        default: source.default,
        localPath,
        sizeBytes: new TextEncoder().encode(text).length,
      })
    } catch (err) {
      missing++
      if (err instanceof SubtitlePreparing) preparingSeconds = Math.min(preparingSeconds ?? Infinity, err.retryAfterSeconds)
      await store.remove(localPath).catch(() => {})
    }
  }
  for (const old of stored) {
    if (!subtitles.some((subtitle) => subtitle.localPath === old.localPath)) await store.remove(old.localPath).catch(() => {})
  }
  return { subtitles, missing, preparingSeconds }
}

// Grows from ten minutes to a week, so a track the server keeps refusing stops costing a request on every foreground
export function subtitleRetryDelayMs(attempts: number): number {
  const minutes = 10 * 4 ** Math.max(0, attempts - 1)
  return Math.min(minutes, 7 * 24 * 60) * 60_000
}

// Never fetched, or some listed tracks still missing, and in both cases only once the back-off has passed
export function subtitlesWanted(file: Pick<DownloadedFile, 'subtitles' | 'subtitlesRetryAt'>, now: number): boolean {
  if (file.subtitles !== undefined && file.subtitlesRetryAt === undefined) return false
  return (file.subtitlesRetryAt ?? 0) <= now
}
