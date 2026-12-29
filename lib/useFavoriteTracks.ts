// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Shared store of favorite track ids behind every heart button, with optimistic toggles and rollback

'use client'

import { api } from '@/lib/api'
import { createTrackMembershipStore } from '@/lib/trackMembershipStore'

const store = createTrackMembershipStore(async () => {
  const { data } = await api.get('/music/favorites/ids')
  return data || []
})

export function refreshFavoriteTrackIds(): Promise<void> {
  return store.refresh()
}

export async function toggleFavoriteTrack(mediaFileId: string): Promise<boolean> {
  const wasFavorite = store.has(mediaFileId)
  store.set(mediaFileId, !wasFavorite)
  try {
    if (wasFavorite) await api.delete(`/music/favorites/${mediaFileId}`)
    else await api.put(`/music/favorites/${mediaFileId}`)
    return !wasFavorite
  } catch (err) {
    store.set(mediaFileId, wasFavorite)
    throw err
  }
}

export function getFavoriteTrackIds(): Set<string> | null {
  return store.getIds()
}

export function useFavoriteTrackIds(): {
  loaded: boolean
  count: number
  isFavorite: (mediaFileId: string) => boolean
} {
  const snapshot = store.useMembership()
  return {
    loaded: snapshot !== null,
    count: snapshot?.size ?? 0,
    isFavorite: (mediaFileId: string) => snapshot?.has(mediaFileId) ?? false,
  }
}
