// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Live feed of library jobs, schedule states and plugin activities over one ref-counted socket to /api/ws/jobs, with a slow REST fallback

'use client'

import { api } from '@/lib/api'
import type { JobLogFrame } from '@/lib/jobLog'
import { createRefCountedSocketStore } from '@/lib/socketStore'
import { createReconnectingSocket } from '@/lib/ws'

export interface FileProblemCounts {
  unreadable?: number
  duplicates?: number
  unnumbered?: number
}

export interface ScanResult {
  added?: number
  replaced?: number
  removed?: number
  failed?: number
  problems?: FileProblemCounts
}

export interface LibraryJob {
  id: string
  library_id: string
  library_name?: string
  job_type: string
  status: string
  progress?: number
  current_item?: string
  logs?: string
  payload?: { source?: string; paths?: string[] }
  result?: ScanResult
  created_at: string
  updated_at: string
  started_at?: string
  completed_at?: string
}

export interface JobSchedule {
  id: string
  enabled: boolean
  interval_minutes: number
  last_run?: string
  next_run?: string
  running: boolean
  paused?: boolean
  extra?: Record<string, number>
}

export interface LibraryWatch {
  library_id: string
  library_name: string
  mode: 'starting' | 'events' | 'poll' | 'unavailable' | 'off'
  reason?: string
  fs?: string
  folders: number
  needed?: number
}

interface ChangeDetectionStatus {
  enabled: boolean
  poll_minutes: number
  libraries: LibraryWatch[]
}

interface PluginActivity {
  plugin_id: string
  plugin_name: string
  key: string
  title: string
  progress?: number
}

interface JobsFeedState {
  jobs: LibraryJob[]
  schedules: JobSchedule[]
  pluginActivities: PluginActivity[]
  changeDetection: ChangeDetectionStatus | null
  connected: boolean
}

const MAX_JOBS = 50
const FALLBACK_INTERVAL_MS = 30000

const EMPTY_STATE: JobsFeedState = { jobs: [], schedules: [], pluginActivities: [], changeDetection: null, connected: false }

let fallback: ReturnType<typeof setInterval> | null = null

const logListeners = new Set<(frame: JobLogFrame) => void>()

export function onJobLog(listener: (frame: JobLogFrame) => void): () => void {
  logListeners.add(listener)
  return () => {
    logListeners.delete(listener)
  }
}

function applyJobUpdate(job: LibraryJob) {
  const { jobs } = store.getState()
  const idx = jobs.findIndex((j) => j.id === job.id)
  if (idx >= 0) {
    const next = [...jobs]
    next[idx] = job
    store.setState({ jobs: next })
  } else {
    store.setState({ jobs: [job, ...jobs].slice(0, MAX_JOBS) })
  }
}

async function fetchFallback() {
  try {
    const { data } = await api.get('/jobs', { params: { limit: MAX_JOBS } })
    store.setState({ jobs: data.jobs || [] })
  } catch {
  }
  try {
    const { data } = await api.get('/admin/jobs/schedules')
    store.setState({
      schedules: data.schedules || [],
      pluginActivities: data.plugin_activities || [],
      changeDetection: data.change_detection || null,
    })
  } catch {
  }
}

function stopFallback() {
  if (fallback) {
    clearInterval(fallback)
    fallback = null
  }
}

const store = createRefCountedSocketStore<JobsFeedState>({
  emptyState: EMPTY_STATE,
  connect: ({ setState }) =>
    createReconnectingSocket({
      path: '/ws/jobs',
      onMessage: (msg) => {
        if (msg.type === 'snapshot' && Array.isArray(msg.jobs)) {
          setState({ jobs: msg.jobs.slice(0, MAX_JOBS) })
        } else if (msg.type === 'job_update' && msg.job) {
          applyJobUpdate(msg.job as LibraryJob)
        } else if (msg.type === 'job_log' && Array.isArray(msg.entries)) {
          for (const listener of logListeners) listener(msg as JobLogFrame)
        } else if (msg.type === 'schedules' && Array.isArray(msg.schedules)) {
          setState({
            schedules: msg.schedules,
            pluginActivities: msg.plugin_activities || [],
            changeDetection: msg.change_detection || null,
          })
        }
      },
      onOpen: () => {
        stopFallback()
        setState({ connected: true })
      },
      onDisconnect: () => {
        setState({ connected: false })
        if (!fallback) fallback = setInterval(fetchFallback, FALLBACK_INTERVAL_MS)
      },
    }),
  onStop: stopFallback,
})

/** Enabled only for an online admin */
export const useJobsFeed = store.useFeed
