// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Shared store of media_file_ids in any of the user's own playlists, so add-to-playlist triggers light up without a request per track

'use client'

import { api } from '@/lib/api'
import { createTrackMembershipStore } from '@/lib/trackMembershipStore'

const store = createTrackMembershipStore(async () => {
  const { data } = await api.get('/playlists/track-ids')
  return Array.isArray(data) ? data : []
})

export function markPlaylisted(mediaFileId: string) {
  store.set(mediaFileId, true)
}

// Only for a track known to be in no owned playlist, which the picker's per-playlist state decides
export function unmarkPlaylisted(mediaFileId: string) {
  store.set(mediaFileId, false)
}

export function usePlaylistedTracks(): { isPlaylisted: (mediaFileId: string) => boolean } {
  const snapshot = store.useMembership()
  return { isPlaylisted: (mediaFileId: string) => snapshot?.has(mediaFileId) ?? false }
}
