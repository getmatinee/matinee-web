// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// One ref-counted socket to /api/ws/insights with the active-stream count and the stats of the header panel and the activity dashboard

'use client'

import { isAudioType } from '@/lib/mediaTypes'
import { createRefCountedSocketStore } from '@/lib/socketStore'
import { createReconnectingSocket } from '@/lib/ws'

interface ServerStats {
  uptime_seconds: number
  active_streams: number
  cpu_percent?: number | null
  memory_used_mb?: number | null
  memory_total_mb?: number | null
}

// Width, height, codecs and bitrate are what the device receives, reason_codec is what it cannot play
export interface StreamMode {
  kind: 'original' | 'container' | 'audio' | 'video'
  reason?: string
  reason_codec?: string
  video_codec?: string
  audio_codec?: string
  width?: number
  height?: number
  bitrate_kbps?: number
}

export interface NowPlayingEntry {
  user_id: string
  username: string
  first_name: string
  avatar_url?: string | null
  media_id: string
  media_file_id: string
  title: string
  file_title: string
  season_number?: number
  episode_number?: number
  episode_title?: string
  media_type: string
  poster_url?: string
  square_poster?: boolean
  duration_seconds: number
  position_seconds: number
  updated_at: string
  paused: boolean
  device: string
  device_detail?: string
  device_form?: string
  device_id?: string
  stream?: StreamMode
}

// Same person on the same file on two devices is the case the device column tells apart, so the device is part of the key
export function nowPlayingRowKey(entry: NowPlayingEntry): string {
  return `${entry.username}-${entry.media_file_id}-${entry.device_id || entry.device}`
}

// Films count as watching and music as listening, and a count without rows yet stays a bare number
export function viewersLabel(
  streams: number,
  entries: Array<Pick<NowPlayingEntry, 'media_type'>>,
  t: (key: string, vars?: Record<string, string>) => string,
): string {
  if (entries.length === 0) return String(streams)
  const listening = entries.filter((entry) => isAudioType(entry.media_type)).length
  const part = (count: number, one: string, many: string) => (count === 0 ? '' : count === 1 ? t(one) : t(many, { count: String(count) }))
  return [
    part(entries.length - listening, 'topbar.watchingOne', 'topbar.watching'),
    part(listening, 'topbar.listeningOne', 'topbar.listening'),
  ].filter(Boolean).join(', ')
}

// The stream count arrives before the rows do, and until then a counted stream passes for a playing one
export function anyonePlaying(entries: Array<Pick<NowPlayingEntry, 'paused'>>): boolean {
  return entries.length === 0 || entries.some((entry) => !entry.paused)
}

// Server drops an active stream not refreshed for this long, so extrapolating further would guess about a session already gone
const ACTIVE_STREAM_WINDOW_SECONDS = 25

// Stored position plus the time since the last report, so a row that stopped being refreshed stops advancing too
export function livePosition(entry: NowPlayingEntry, now: number): number {
  if (entry.paused) return entry.position_seconds
  const age = Math.max(0, (now - Date.parse(entry.updated_at)) / 1000)
  return entry.position_seconds + Math.min(ACTIVE_STREAM_WINDOW_SECONDS, age)
}

export interface BandwidthPoint {
  t: number
  bytes: number
}

interface GPUStats {
  available: boolean
  backend?: string
  name?: string
  gpu_util?: number | null
  enc_util?: number | null
  dec_util?: number | null
  temp_c?: number | null
  mem_used_mb?: number | null
  mem_total_mb?: number | null
}

interface InsightsFeedState {
  activeStreams: number
  server: ServerStats | null
  nowPlaying: NowPlayingEntry[]
  bandwidth: BandwidthPoint[]
  gpu: GPUStats | null
}

const EMPTY_STATE: InsightsFeedState = {
  activeStreams: 0,
  server: null,
  nowPlaying: [],
  bandwidth: [],
  gpu: null,
}

const store = createRefCountedSocketStore<InsightsFeedState>({
  emptyState: EMPTY_STATE,
  pauseWhileHidden: true,
  connect: ({ setState }) =>
    createReconnectingSocket({
      path: '/ws/insights',
      initialDelayMs: 10000,
      onMessage: (msg) => {
        if (msg.type === 'insights' && typeof msg.active_streams === 'number') {
          setState({ activeStreams: msg.active_streams })
        } else if (msg.type === 'stats') {
          setState({
            server: msg.server || null,
            nowPlaying: msg.now_playing?.entries || [],
            bandwidth: msg.bandwidth?.points || [],
            gpu: msg.gpu || null,
          })
        }
      },
    }),
})

export const useInsightsFeed = store.useFeed
