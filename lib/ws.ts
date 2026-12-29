// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Reconnecting admin WebSocket client of every live feed, with token auth and silent refresh, exponential backoff and JSON parsing

import { expireSession, getApiUrl, getAuthToken, isAuthTokenExpired, refreshSession } from '@/lib/api'

const JITTER_FRACTION = 0.3
const MAX_DELAY_MS = 120000

// Spreads the delay, or every client that lost the same server comes back in lockstep
export function withJitter(delayMs: number, random: () => number = Math.random): number {
  const factor = Math.min(1, Math.max(0, random()))
  return Math.round(delayMs * (1 + factor * JITTER_FRACTION))
}

// The server selects "matinee". In the URL the token would end up in access logs
function socketProtocols(token: string): string[] {
  return ['matinee', `token.${token}`]
}

// Sockets waiting out a backoff, which a returning network lets connect at once instead of up to two minutes later
const waitingSockets = new Set<() => void>()
let listeningForNetwork = false

export function reconnectSocketsNow(): void {
  for (const reconnect of Array.from(waitingSockets)) reconnect()
}

export interface ReconnectingSocketOptions {
  path: string
  onMessage: (msg: any) => void
  onOpen?: () => void
  onDisconnect?: () => void
  initialDelayMs?: number
}

export interface ReconnectingSocket {
  close(): void
}

export function createReconnectingSocket(options: ReconnectingSocketOptions): ReconnectingSocket {
  const initialDelay = options.initialDelayMs ?? 5000

  let ws: WebSocket | null = null
  let retry: ReturnType<typeof setTimeout> | null = null
  let closed = false
  let delay = initialDelay

  if (!listeningForNetwork && typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
    listeningForNetwork = true
    window.addEventListener('online', reconnectSocketsNow)
  }

  const reconnectNow = () => {
    if (closed || !retry) return
    clearTimeout(retry)
    retry = null
    waitingSockets.delete(reconnectNow)
    delay = initialDelay
    connect()
  }

  const scheduleRetry = () => {
    if (closed || retry) return
    retry = setTimeout(() => {
      retry = null
      waitingSockets.delete(reconnectNow)
      connect()
    }, withJitter(delay))
    waitingSockets.add(reconnectNow)
    delay = Math.min(delay * 2, MAX_DELAY_MS)
  }

  const connect = () => {
    if (closed) return
    if (isAuthTokenExpired()) {
      void refreshSession().then((ok) => {
        if (closed) return
        if (ok) {
          connect()
        } else {
          closed = true
          expireSession()
        }
      }).catch(() => {
        if (closed) return
        options.onDisconnect?.()
        scheduleRetry()
      })
      return
    }
    try {
      ws = new WebSocket(`${getApiUrl().replace(/^http/, 'ws')}${options.path}`, socketProtocols(getAuthToken() || ''))
      ws.onopen = () => {
        delay = initialDelay
        options.onOpen?.()
      }
      ws.onmessage = (event) => {
        try {
          options.onMessage(JSON.parse(event.data))
        } catch {
        }
      }
      // An explicit close is not a disconnect the feed should show
      ws.onclose = () => {
        if (closed) return
        options.onDisconnect?.()
        scheduleRetry()
      }
      ws.onerror = () => ws?.close()
    } catch {
      scheduleRetry()
    }
  }
  connect()

  return {
    close() {
      closed = true
      if (retry) clearTimeout(retry)
      waitingSockets.delete(reconnectNow)
      ws?.close()
    },
  }
}
