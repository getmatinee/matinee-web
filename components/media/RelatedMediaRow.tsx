// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// The "More like this" shelf at the foot of a detail page, with the titles the server scored closest

'use client'

import { useEffect, useState } from 'react'

import type { PlaybackStateInfo } from '@/components/MediaGrid'
import MediaHubRow from '@/components/media/MediaHubRow'
import PosterCard from '@/components/media/PosterCard'
import { api } from '@/lib/api'
import { useTranslation } from '@/lib/i18n'
import { mediaDetailPath } from '@/lib/mediaRoutes'
import { withPlaybackSummaries } from '@/lib/playbackSummary'
import { coverAspect } from '@/lib/posterLayout'

interface RelatedItem {
  id: string
  title: string
  poster_url?: string
  release_date?: string
  media_type: string
  square_poster?: boolean
  playback_state?: PlaybackStateInfo
}

export default function RelatedMediaRow({ mediaId }: { mediaId: string }) {
  const { t } = useTranslation()
  const [items, setItems] = useState<RelatedItem[]>([])

  useEffect(() => {
    let cancelled = false
    setItems([])
    api
      .get(`/media/${mediaId}/related`)
      .then(async ({ data }) => {
        const merged = await withPlaybackSummaries<RelatedItem>(data?.media ?? [])
        if (!cancelled) setItems(merged)
      })
      .catch(() => !cancelled && setItems([]))
    return () => {
      cancelled = true
    }
  }, [mediaId])

  if (items.length === 0) return null

  // Seeds are only compared against their own family, so the first item settles the cover shape for the row
  const aspect = coverAspect(items[0])

  return (
    <MediaHubRow title={t('related.moreLikeThis')} aspect={aspect}>
      {items.map((item) => (
        <PosterCard
          key={item.id}
          item={{
            id: item.id,
            title: item.title,
            poster_url: item.poster_url,
            release_date: item.release_date,
            media_type: item.media_type,
            square_poster: item.square_poster,
            playback_state: item.playback_state,
          }}
          href={mediaDetailPath(item.media_type, item.id)}
        />
      ))}
    </MediaHubRow>
  )
}
