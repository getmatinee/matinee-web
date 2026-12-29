// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Single choke point for progress reporting, PUT online and queued for a batch sync offline or when the PUT fails

import { api, getSessionScope, getAuthToken, getApiUrl } from '@/lib/api'
import { isNativeApp } from '@/lib/runtimeConfig'
import { queueProgress } from '@/lib/offline/progressQueue'

export interface PlaybackReport {
  media_file_id: string
  current_time_seconds: number
  watched: boolean
  paused?: boolean
  stopped?: boolean
  attempt_id?: string
}

// Verdict of the live upsert. Queued entries replay later and never carry one
export interface PlaybackStateResponse {
  status?: 'updated' | 'skipped' | 'expired'
  reason?: 'stopped' | 'superseded'
  watched?: boolean
}

let offline = false
export function setPlaybackReporterOffline(value: boolean): void {
  offline = value
}

export async function reportPlayback(report: PlaybackReport): Promise<PlaybackStateResponse | undefined> {
  // Stop only matters live, since the batch sync writes every entry it applies as an ended session anyway
  const scope = getSessionScope()
  const expectedSession = scope ? { scope, token: getAuthToken()!, baseURL: getApiUrl() } : undefined
  const queueable = { ...report }
  delete queueable.stopped
  if (isNativeApp() && offline) {
    await queueProgress(queueable, scope)
    return undefined
  }
  try {
    const { data } = await api.put('/playback/state', report, { expectedSession })
    return data as PlaybackStateResponse
  } catch (error) {
    if (isNativeApp()) {
      await queueProgress(queueable, scope)
      return undefined
    }
    throw error
  }
}
