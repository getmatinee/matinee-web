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

const resets = new Set<(signedIn: boolean) => void>()

// The marks belong to one account, and a signed-in one asks again at once for what is on screen
export function resetTrackMemberships(signedIn: boolean): void {
  for (const reset of resets) reset(signedIn)
}

export function createTrackMembershipStore(fetchIds: () => Promise<string[]>): TrackMembershipStore {
  let ids: Set<string> | null = null
  let inflight: Promise<void> | null = null
  let account = 0
  const listeners = new Set<() => void>()

  function notify() {
    for (const listener of listeners) listener()
  }

  function ensureLoaded() {
    if (ids !== null || inflight) return
    const asked = account
    const pending = fetchIds()
      .then((fetched) => {
        if (asked !== account) return
        ids = new Set(fetched)
        notify()
      })
      .catch(() => {})
      .finally(() => {
        if (inflight === pending) inflight = null
      })
    inflight = pending
  }

  async function refresh(): Promise<void> {
    const asked = account
    try {
      const fetched = await fetchIds()
      if (asked !== account) return
      ids = new Set(fetched)
      notify()
    } catch {
    }
  }

  resets.add((signedIn) => {
    account++
    ids = null
    inflight = null
    notify()
    if (signedIn && listeners.size > 0) ensureLoaded()
  })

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
