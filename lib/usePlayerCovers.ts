// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Covers of the music player, taken from the poster saved with a download first so they show without a network

'use client'

import { useCallback, useState } from 'react'
import { useAssetSrc } from '@/lib/useAssetSrc'
import { useLocalArtwork, useOfflineItem } from '@/lib/offline/useOfflineItem'

export interface CoverSource {
  src: string | undefined
  onError: () => void
}

// Undefined draws the cover placeholder. A saved poster still resolving shows the placeholder rather than asking the server
export function playerCoverSource(
  localPath: string | undefined,
  localBroken: boolean,
  localSrc: string | null,
  serverSrc: string | undefined,
): string | undefined {
  if (localPath && !localBroken) return localSrc ?? undefined
  return serverSrc
}

export function usePlayerCovers(albumId?: string, posterUrl?: string): { small: CoverSource; large: CoverSource } {
  const localPath = useOfflineItem(albumId, (item) => item?.artwork?.poster)
  const localSrc = useLocalArtwork(localPath)
  const [brokenPath, setBrokenPath] = useState<string>()
  const localBroken = Boolean(localPath) && brokenPath === localPath
  const small = useAssetSrc(posterUrl, undefined, 480)
  const large = useAssetSrc(posterUrl, undefined, 960)
  const onLocalError = useCallback(() => setBrokenPath(localPath), [localPath])
  const usesLocal = Boolean(localPath) && !localBroken
  return {
    small: { src: playerCoverSource(localPath, localBroken, localSrc, small.src), onError: usesLocal ? onLocalError : small.onError },
    large: { src: playerCoverSource(localPath, localBroken, localSrc, large.src), onError: usesLocal ? onLocalError : large.onError },
  }
}
