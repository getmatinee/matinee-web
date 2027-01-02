// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Stream session plumbing of the audio and video players, from opening and releasing sessions to local files and the audio queue's session cache

import { api, resolveStreamUrl } from '@/lib/api'
import { isNativeApp } from '@/lib/runtimeConfig'
import { getLocalFileSnapshot } from '@/lib/offline/catalog'
import { convertFileSrc, getFileUri } from '@/lib/native/capacitor'
import { localMediaUrl } from '@/lib/native/localMedia'
import { damagedAtSeconds } from '@/lib/playerRecovery'
import type { LocalSubtitleFile } from '@/lib/mediaFileTracks'
import type { DirectSubtitle } from '@/lib/playerSubtitles'

export interface LocalSource {
  url: string
  durationSeconds?: number
  subtitles: DirectSubtitle[]
}

// Synchronous, so the player can pick its path for a downloaded file before anything touches the network
export function hasLocalFile(fileId: string): boolean {
  return isNativeApp() && Boolean(getLocalFileSnapshot(fileId)?.file.localPath)
}

type LocalUrlResolver = (path: string) => Promise<string | null>

async function capacitorFileUrl(path: string): Promise<string | null> {
  const uri = await getFileUri(path)
  return uri ? convertFileSrc(uri) : null
}

// The Capacitor file URL is only the fallback, since its server reports a wrong length past 2 GiB on Android and buffers whole ranges on iOS
export async function localFileUrl(path: string, localMedia: LocalUrlResolver = localMediaUrl, fileUrl: LocalUrlResolver = capacitorFileUrl): Promise<string | null> {
  return (await localMedia(path)) ?? fileUrl(path)
}

// Subtitles whose file is missing or unresolvable are left out rather than failing the video
export async function localSubtitleSources(subtitles: LocalSubtitleFile[] | undefined, resolve: (path: string) => Promise<string | null>): Promise<DirectSubtitle[]> {
  const files = (subtitles ?? []).filter((subtitle): subtitle is LocalSubtitleFile & { localPath: string } => Boolean(subtitle.localPath))
  const urls = await Promise.all(files.map((subtitle) => resolve(subtitle.localPath).catch(() => null)))
  return files.flatMap((subtitle, index) => {
    const url = urls[index]
    if (!url) return []
    return [{ index, language: subtitle.language || 'und', title: subtitle.title ?? '', forced: Boolean(subtitle.forced), url }]
  })
}

// Downloaded copies in the native shell play from disk without a server session
export async function resolveLocalSource(fileId: string): Promise<LocalSource | null> {
  if (!hasLocalFile(fileId)) return null
  const { file } = getLocalFileSnapshot(fileId)!
  const [url, subtitles] = await Promise.all([
    localFileUrl(file.localPath),
    localSubtitleSources(file.subtitles, (path) => localFileUrl(path)),
  ])
  if (!url) return null
  return { url, durationSeconds: file.durationSeconds, subtitles }
}

// attemptId rides on every progress report, so a delayed report cannot move the playback that replaced it
export interface StreamSession {
  url: string
  sessionId?: string
  duration?: number
  format?: string
  subtitles?: unknown[]
  sourceHeight?: number
  attemptId?: string
  damagedAt?: number | null
}

export interface StreamSessionRequest {
  media_file_id: string
  previous_attempt_id?: string
  force_hls?: boolean
  quality: string
  video_codecs?: string[]
  audio_codecs?: string[]
  containers?: string[]
  video_limits?: string[]
  audio_track_index?: number
  subtitle_track_index?: number
}

// Passing audio_track_index always yields HLS, since direct play cannot map a track other than the container's default
export async function openStreamSession(request: StreamSessionRequest): Promise<StreamSession> {
  const { data } = await api.post('/stream/sessions', request)
  return {
    url: resolveStreamUrl(data.url),
    sessionId: data.session_id as string | undefined,
    duration: data.duration as number | undefined,
    format: data.format as string | undefined,
    subtitles: Array.isArray(data.subtitles) ? data.subtitles : undefined,
    sourceHeight: typeof data.source_height === 'number' && data.source_height > 0 ? data.source_height : undefined,
    attemptId: typeof data.attempt_id === 'string' && data.attempt_id ? data.attempt_id : undefined,
    damagedAt: damagedAtSeconds(data.damaged_at_seconds),
  }
}

// Fire-and-forget, since nothing useful can be done about a failed DELETE here
export function releaseStreamSession(sessionId: string | null | undefined, delayMs = 0): void {
  if (!sessionId) return
  const fire = () => {
    api.delete(`/stream/sessions/${sessionId}`).catch(() => {})
  }
  if (delayMs > 0) window.setTimeout(fire, delayMs)
  else fire()
}

export async function retireStreamSession(fileId: string, session: StreamSession | null | undefined, positionSeconds: number): Promise<void> {
  if (!session) return
  try {
    await api.put('/playback/state', {
      media_file_id: fileId,
      current_time_seconds: positionSeconds,
      stopped: true,
      paused: true,
      watched: false,
      attempt_id: session.attemptId,
    })
  } catch {
  } finally {
    releaseStreamSession(session.sessionId)
  }
}

// Stream limit arrives as a 429 both players translate. Returns the limit for interpolation, null otherwise
export function streamLimitFromError(err: unknown): string | null {
  const response = (err as { response?: { status?: number; data?: { code?: string; limit?: unknown } } })?.response
  if (response?.status === 429 && response.data?.code === 'player.streamLimitReached') {
    return String(response.data.limit ?? '')
  }
  return null
}

type SessionCacheOptions = {
  request: (fileId: string) => Omit<StreamSessionRequest, 'media_file_id'> | Promise<Omit<StreamSessionRequest, 'media_file_id'>>
  onError: (err: unknown, quiet: boolean, fileId: string) => void
}

// One entry per media file with the session to free when it leaves the play window. Cached promises let concurrent ensures share one request
export class StreamSessionCache {
  private entries = new Map<string, Promise<StreamSession | null>>()
  private options: SessionCacheOptions

  constructor(options: SessionCacheOptions) {
    this.options = options
  }

  ensure(fileId: string, quiet = false, previousAttemptId?: string): Promise<StreamSession | null> {
    const cached = this.entries.get(fileId)
    if (cached) return cached
    const asked = this.options.request(fileId)
    const promise = (async () => {
      const request = await asked
      const local = await resolveLocalSource(fileId)
      if (local && request.subtitle_track_index == null) return { url: local.url, duration: local.durationSeconds }
      return openStreamSession({ media_file_id: fileId, ...(previousAttemptId ? { previous_attempt_id: previousAttemptId } : {}), ...request })
    })().catch((err: unknown) => {
      if (this.entries.get(fileId) === promise) {
        this.entries.delete(fileId)
        this.options.onError(err, quiet, fileId)
      }
      return null
    })
    this.entries.set(fileId, promise)
    return promise
  }

  // Caller owns releasing the handed-over session from then on, as when a pre-warmed part starts playing
  take(fileId: string): Promise<StreamSession | null> | undefined {
    const pending = this.entries.get(fileId)
    this.entries.delete(fileId)
    return pending
  }

  release(fileId: string): void {
    const pending = this.entries.get(fileId)
    if (!pending) return
    this.entries.delete(fileId)
    void pending.then((session) => releaseStreamSession(session?.sessionId))
  }

  releaseAllExcept(keep?: Set<string | undefined>): void {
    for (const fileId of [...this.entries.keys()]) {
      if (!keep?.has(fileId)) this.release(fileId)
    }
  }
}
