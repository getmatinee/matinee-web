// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Poster card for horizontal shelves with the cover, watched and progress indicators and optional play and edit actions

'use client'

import Link from 'next/link'
import { FiPlay } from 'react-icons/fi'
import type { PlaybackStateInfo } from '@/components/MediaGrid'
import PosterFrame from '@/components/media/PosterFrame'
import { useTranslation } from '@/lib/i18n'
import { releaseYear } from '@/lib/format'
import { progressPercent } from '@/lib/progressPercent'
import { POSTER_CARD_WIDTH, coverAspect, posterCardIntrinsicHeight } from '@/lib/posterLayout'

interface PosterCardItem {
  id: string
  title: string
  poster_url?: string
  release_date?: string
  media_type: string
  square_poster?: boolean
  playback_state?: PlaybackStateInfo
}

interface PosterCardProps {
  item: PosterCardItem
  href: string
  subtitle?: string
  onPlay?: () => void
  onEdit?: () => void
  onRemove?: () => void
  removeLabel?: string
}

export default function PosterCard({ item, href, subtitle, onPlay, onEdit, onRemove, removeLabel }: PosterCardProps) {
  const { t } = useTranslation()
  const progress = progressPercent(item.playback_state)
  const watched = item.playback_state?.watched
  const aspect = coverAspect(item)

  const handlePlay = (e: React.MouseEvent) => {
    e.preventDefault()
    e.stopPropagation()
    onPlay?.()
  }

  return (
    <div
      className="flex-shrink-0 group"
      style={{
        width: POSTER_CARD_WIDTH,
        contentVisibility: 'auto',
        containIntrinsicSize: `${POSTER_CARD_WIDTH}px ${posterCardIntrinsicHeight(aspect)}px`,
      }}
    >
      <div className="relative">
        <Link href={href} className="block">
          <PosterFrame
            src={item.poster_url}
            alt={item.title}
            aspect={aspect}
            sizes="165px"
            thumbWidth={480}
            watched={watched}
            progress={progress}
            onEdit={onEdit}
            editLabel={t('metadataEditor.title')}
            onRemove={onRemove}
            removeLabel={removeLabel}
          />
        </Link>
        {onPlay && (
          // Only the circle takes the click, so the rest of the cover still opens the title
          <div className="absolute inset-0 flex items-end justify-end p-2 [@media(hover:hover)_and_(pointer:fine)]:items-center [@media(hover:hover)_and_(pointer:fine)]:justify-center pointer-events-none z-10">
            <button
              type="button"
              onClick={handlePlay}
              aria-label={t('player.playTitle', { title: item.title })}
              className="theme-dark pointer-events-auto flex h-9 w-9 items-center justify-center rounded-full bg-scrim-70 [@media(hover:hover)_and_(pointer:fine)]:h-12 [@media(hover:hover)_and_(pointer:fine)]:w-12 [@media(hover:hover)_and_(pointer:fine)]:bg-primary-500 [@media(hover:hover)_and_(pointer:fine)]:hover:bg-primary-400 [@media(hover:hover)_and_(pointer:fine)]:opacity-0 group-hover:opacity-100 focus-visible:opacity-100 transition-opacity"
            >
              <FiPlay className="ml-0.5 h-4 w-4 text-white [@media(hover:hover)_and_(pointer:fine)]:h-5 [@media(hover:hover)_and_(pointer:fine)]:w-5" />
            </button>
          </div>
        )}
      </div>
      <Link href={href} className="block mt-2 h-10 overflow-hidden">
        <h3 className="font-semibold text-sm line-clamp-1 group-hover:text-primary-300 transition-colors">
          {item.title}
        </h3>
        {subtitle ? (
          <p className="caption mt-0.5 line-clamp-1">{subtitle}</p>
        ) : (
          item.release_date && (
            <p className="caption mt-0.5">
              {releaseYear(item.release_date)}
            </p>
          )
        )}
      </Link>
    </div>
  )
}
