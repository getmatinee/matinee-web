// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Episode found by the search, whose picture and title play it and whose second line leads to its place in the series
'use client'

import Image from 'next/image'
import Link from 'next/link'
import { FiCheckCircle, FiPlay } from 'react-icons/fi'
import CoverPlaceholder from '@/components/media/CoverPlaceholder'
import { ProgressBar } from '@/components/ui/ProgressBar'
import { episodeName, formatEpisodeCode } from '@/lib/episodeTitle'
import { formatDuration } from '@/lib/format'
import { useTranslation } from '@/lib/i18n'
import { episodePath } from '@/lib/mediaRoutes'
import type { SearchEpisode } from '@/lib/search'
import { useAssetSrc } from '@/lib/useAssetSrc'

export default function EpisodeCard({ episode, onPlay }: { episode: SearchEpisode; onPlay: () => void }) {
  const { t } = useTranslation()
  const { src: still, onError } = useAssetSrc(episode.still_url || episode.backdrop_url, undefined, 480)
  const title = episodeName(episode.episode_title) ?? t('seriesDetail.episodeNumber', { number: String(episode.episode_number) })
  const progress = episode.progress_percent ?? 0
  return (
    <div className="group relative min-w-0">
      <div className="relative aspect-video overflow-hidden rounded-card bg-surface-2">
        {still ? (
          <Image src={still} alt="" fill sizes="320px" className="object-cover transition-transform group-hover:scale-105" onError={onError} unoptimized />
        ) : (
          <CoverPlaceholder />
        )}
        <span aria-hidden className="theme-dark absolute inset-0 flex items-center justify-center bg-scrim-40 opacity-0 transition-opacity group-hover:opacity-100">
          <FiPlay className="size-8 text-white" />
        </span>
        {episode.watched ? (
          <span className="absolute bottom-2 left-2 flex h-5 w-5 items-center justify-center rounded-full bg-primary-500 shadow-lg">
            <FiCheckCircle className="h-3.5 w-3.5 text-white" />
          </span>
        ) : progress > 0 ? (
          <span className="absolute inset-x-2 bottom-2">
            <ProgressBar value={progress} height="xs" />
          </span>
        ) : null}
        {episode.duration_seconds && (episode.watched || progress <= 0) ? (
          <span className="absolute bottom-2 right-2 rounded-control bg-scrim-80 px-1.5 py-0.5 text-xs tabular-nums text-white">{formatDuration(episode.duration_seconds)}</span>
        ) : null}
      </div>
      <h3 className="mt-2 text-sm font-semibold">
        <button
          type="button"
          onClick={onPlay}
          aria-label={t('player.playTitle', { title })}
          className="line-clamp-2 text-left after:absolute after:inset-0 after:rounded-card focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:outline-primary-300 group-hover:text-primary-300"
        >
          {title}
        </button>
      </h3>
      <p className="caption relative z-10 mt-0.5 w-fit max-w-full truncate">
        <Link href={episodePath(episode.media_type, episode.media_id, episode.id)} className="hover:text-primary-300">
          {[episode.title, formatEpisodeCode(episode.season_number, episode.episode_number)].filter(Boolean).join(', ')}
        </Link>
      </p>
    </div>
  )
}
