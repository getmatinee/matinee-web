// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Shared progress reporting of the audio and video players, from the save cadence and paused keep-alive to the expired verdict and resume loading

import { api } from '@/lib/api'
import { isNativeApp } from '@/lib/runtimeConfig'
import { getQueuedProgress } from '@/lib/offline/progressQueue'
import type { QueuedProgress } from '@/lib/offline/progressQueueCore'
import { reportPlayback } from '@/lib/offline/playbackReporter'

// Paused players get no timeupdate, so they refresh the server row on this cadence before it ages out after 25s
const PAUSED_KEEPALIVE_MS = 10000

interface ProgressSnapshot {
  mediaFileId: string
  currentTime: number
  watched: boolean
  paused: boolean
  stopped: boolean
  attemptId?: string
}

// Retire rule, armed in createProgressReporter. The native reporters mirror this exact function
export function retiredReportDropped(
  stopped: boolean,
  mediaFileId: string,
  retiredFileId: string | null,
): boolean {
  return !stopped && mediaFileId === retiredFileId
}

// Server applies the watched threshold itself when the duration is known, so true travels only for the player's own verdict at a track end
export function watchedFlag(verdict?: boolean): boolean {
  return verdict === true
}

export interface ProgressReporter {
  save: (snapshot: ProgressSnapshot, opts: { force?: boolean; minIntervalMs: number }) => Promise<void>
  retire: (fileId: string) => void
  reset: () => void
  startPausedKeepAlive: (fileId: string, tick: () => void) => void
  stopPausedKeepAlive: () => void
}

// Expiry distinguishes a timed-out pause, an administrative stop and ordinary playback retirement
export type ExpiredReason = 'paused' | 'stopped' | 'superseded' | 'ended'

// Older servers omit the reason only for pause expiry, while other retirements do not need a failure notice
export function expiredReason(reason?: string): ExpiredReason {
  if (reason === 'stopped') return 'stopped'
  if (reason === 'superseded') return 'superseded'
  return !reason || reason === 'paused' ? 'paused' : 'ended'
}

// One per player. onExpired names the file whose live report came back expired, and the caller stops its keep-alive, frees that session and stays paused
export function createProgressReporter(onExpired: (fileId: string, reason: ExpiredReason) => void): ProgressReporter {
  let generation = 0
  let lastSave = 0
  let retiredFileId: string | null = null
  let keepAlive: ReturnType<typeof setInterval> | null = null
  const stopPausedKeepAlive = () => {
    if (keepAlive) {
      clearInterval(keepAlive)
      keepAlive = null
    }
  }
  return {
    save(snapshot, { force = false, minIntervalMs }) {
      if (retiredReportDropped(snapshot.stopped, snapshot.mediaFileId, retiredFileId)) {
        return Promise.resolve()
      }
      const now = Date.now()
      if (!force && now - lastSave < minIntervalMs) return Promise.resolve()
      lastSave = now
      if (snapshot.stopped) retiredFileId = snapshot.mediaFileId
      // Queued entries return no body, so expiry only ever applies live
      const attempt = generation
      return reportPlayback({
        media_file_id: snapshot.mediaFileId,
        current_time_seconds: snapshot.currentTime,
        watched: snapshot.watched,
        paused: snapshot.paused,
        stopped: snapshot.stopped,
        attempt_id: snapshot.attemptId,
      })
        .then((res) => {
          if (attempt !== generation || snapshot.stopped || snapshot.mediaFileId === retiredFileId) return
          if (res?.status === 'expired') onExpired(snapshot.mediaFileId, expiredReason(res.reason))
        })
        .catch(() => {})
    },
    retire(fileId) {
      retiredFileId = fileId
    },
    reset() {
      generation++
      lastSave = 0
      retiredFileId = null
    },
    startPausedKeepAlive(fileId, tick) {
      stopPausedKeepAlive()
      keepAlive = setInterval(() => {
        if (retiredFileId === fileId) {
          stopPausedKeepAlive()
          return
        }
        tick()
      }, PAUSED_KEEPALIVE_MS)
    },
    stopPausedKeepAlive,
  }
}

export interface ResumeState {
  currentTime: number
  durationSeconds?: number
}

// Unflushed progress of this device is newer than anything this device told the server
export function resumeFromQueued(entry: Pick<QueuedProgress, 'current_time_seconds' | 'watched'> | undefined): ResumeState | null {
  if (!entry) return null
  return { currentTime: entry.current_time_seconds > 0 && !entry.watched ? entry.current_time_seconds : 0 }
}

// Falls back to the offline queue in the native shell when the server is unreachable. Watched titles restart at zero
export async function fetchResumeState(fileId: string, timeoutMs?: number): Promise<ResumeState | null> {
  try {
    const { data } = await api.get(`/playback/state/${fileId}`, timeoutMs ? { timeout: timeoutMs } : undefined)
    return {
      currentTime: data?.current_time_seconds > 0 && !data?.watched ? data.current_time_seconds : 0,
      durationSeconds: data?.duration_seconds || undefined,
    }
  } catch {
    if (!isNativeApp()) return null
    return resumeFromQueued(await getQueuedProgress(fileId).catch(() => undefined))
  }
}

// Downloaded files must start on a dead network too, so the queue answers first and the server only gets a few seconds
const LOCAL_RESUME_TIMEOUT_MS = 2500

export async function fetchLocalResumeState(fileId: string): Promise<ResumeState | null> {
  const queued = resumeFromQueued(await getQueuedProgress(fileId).catch(() => undefined))
  return queued ?? fetchResumeState(fileId, LOCAL_RESUME_TIMEOUT_MS)
}
