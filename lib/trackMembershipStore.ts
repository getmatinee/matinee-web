// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Session-wide store of a media_file_id set that every mounted button shares and re-renders on together

'use client'

import { useSyncExternalStore } from 'react'

export interface TrackMembershipStore {
  has(mediaFileId: string): boolean
  set(mediaFileId: string, member: boolean): void
  refresh(): Promise<void>
  getIds(): Set<string> | null
  useMembership(): Set<string> | null
}

export function createTrackMembershipStore(fetchIds: () => Promise<string[]>): TrackMembershipStore {
  let ids: Set<string> | null = null
  let inflight: Promise<void> | null = null
  const listeners = new Set<() => void>()

  function notify() {
    for (const listener of listeners) listener()
  }

  function ensureLoaded() {
    if (ids !== null || inflight) return
    inflight = fetchIds()
      .then((fetched) => {
        ids = new Set(fetched)
        notify()
      })
      .catch(() => {})
      .finally(() => {
        inflight = null
      })
  }

  async function refresh(): Promise<void> {
    try {
      ids = new Set(await fetchIds())
      notify()
    } catch {
    }
  }

  // Replaced rather than mutated so useSyncExternalStore sees a new snapshot and every mounted button re-renders
  function set(mediaFileId: string, member: boolean) {
    if (member === (ids?.has(mediaFileId) ?? false)) return
    const next = new Set(ids ?? [])
    if (member) next.add(mediaFileId)
    else next.delete(mediaFileId)
    ids = next
    notify()
  }

  function subscribe(listener: () => void): () => void {
    listeners.add(listener)
    ensureLoaded()
    return () => listeners.delete(listener)
  }

  function getSnapshot(): Set<string> | null {
    return ids
  }

  function useMembership(): Set<string> | null {
    return useSyncExternalStore(subscribe, getSnapshot, () => null)
  }

  return {
    has: (mediaFileId) => ids?.has(mediaFileId) ?? false,
    set,
    refresh,
    getIds: () => ids,
    useMembership,
  }
}
