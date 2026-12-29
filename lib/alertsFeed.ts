// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Live feed of the lasting server problems and the one-off alerts over one ref-counted socket to /api/ws/alerts

'use client'

import { createRefCountedSocketStore } from '@/lib/socketStore'
import { createReconnectingSocket } from '@/lib/ws'

export interface AlertEntry {
  timestamp: string
  level: string
  source: string
  message: string
  code?: string
  params?: Record<string, string>
}

export interface ServerProblem {
  id: string
  level: 'error' | 'warn'
  kind: string
  code: string
  params?: Record<string, string>
  since: string
}

interface AlertsFeedState {
  problems: ServerProblem[]
  bannerHidden: boolean
  alerts: AlertEntry[]
}

const MAX_ALERTS = 50
const EMPTY_STATE: AlertsFeedState = { problems: [], bannerHidden: false, alerts: [] }

// Reconnect sends the problems again as its first frame, so the last known set stays up while the socket is down
const store = createRefCountedSocketStore<AlertsFeedState>({
  emptyState: EMPTY_STATE,
  connect: ({ setState, getState }) =>
    createReconnectingSocket({
      path: '/ws/alerts',
      onMessage: (msg) => {
        if (msg.type === 'problems') {
          setState({ problems: Array.isArray(msg.problems) ? msg.problems : [], bannerHidden: Boolean(msg.banner_hidden) })
        } else if (msg.type === 'snapshot' && Array.isArray(msg.entries)) {
          setState({ alerts: [...getState().alerts, ...msg.entries].slice(-MAX_ALERTS) })
        } else if (msg.type === 'alert' && msg.entry) {
          setState({ alerts: [...getState().alerts, msg.entry as AlertEntry].slice(-MAX_ALERTS) })
        }
      },
    }),
})

/** Enabled only for an admin outside kids mode and online */
export const useAlertsFeed = store.useFeed
