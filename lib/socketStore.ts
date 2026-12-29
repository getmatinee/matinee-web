// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Ref-counted store around one shared live WebSocket, opened by the first enabled subscriber and closed by the last

'use client'

import { useEffect, useSyncExternalStore } from 'react'
import type { ReconnectingSocket } from '@/lib/ws'

// acquire counts one subscriber and returns its release, which is what useFeed does for a mounted component
export interface RefCountedSocketStore<T> {
  setState(next: Partial<T>): void
  getState(): T
  acquire(): () => void
  useFeed(enabled: boolean): T
}

// pauseWhileHidden closes the socket while the tab is in the background, for a feed the server computes only while someone listens
interface RefCountedSocketStoreOptions<T> {
  emptyState: T
  connect(store: Pick<RefCountedSocketStore<T>, 'setState' | 'getState'>): ReconnectingSocket
  onStop?(): void
  pauseWhileHidden?: boolean
}

export function createRefCountedSocketStore<T>(
  options: RefCountedSocketStoreOptions<T>,
): RefCountedSocketStore<T> {
  let state = options.emptyState
  let refs = 0
  let socket: ReconnectingSocket | null = null
  const listeners = new Set<() => void>()

  function setState(next: Partial<T>) {
    state = { ...state, ...next }
    for (const listener of listeners) listener()
  }

  function getState(): T {
    return state
  }

  function stop() {
    socket?.close()
    socket = null
    options.onStop?.()
    state = options.emptyState
    for (const listener of listeners) listener()
  }

  // Paused feeds keep their last state, so the page shows it again at once and the socket refreshes it
  function sync() {
    const wanted = refs > 0 && !(options.pauseWhileHidden && document.hidden)
    if (wanted && !socket) socket = options.connect({ setState, getState })
    if (!wanted && socket) {
      socket.close()
      socket = null
    }
  }

  function acquire(): () => void {
    refs++
    if (refs === 1 && options.pauseWhileHidden) document.addEventListener('visibilitychange', sync)
    sync()
    return () => {
      refs--
      if (refs > 0) return
      if (options.pauseWhileHidden) document.removeEventListener('visibilitychange', sync)
      stop()
    }
  }

  function subscribe(listener: () => void): () => void {
    listeners.add(listener)
    return () => listeners.delete(listener)
  }

  function getSnapshot(): T {
    return state
  }

  function useFeed(enabled: boolean): T {
    useEffect(() => {
      if (!enabled) return
      return acquire()
    }, [enabled])
    return useSyncExternalStore(subscribe, getSnapshot, () => options.emptyState)
  }

  return { setState, getState, acquire, useFeed }
}
