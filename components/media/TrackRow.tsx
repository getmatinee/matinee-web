// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// One track row for every audio track list, with optional slots, rendered as an li inside the caller's ol

'use client'

import type { ReactNode } from 'react'
import Link from 'next/link'
import { FiCheckCircle, FiCircle } from 'react-icons/fi'
import MediaCover from '@/components/media/MediaCover'
import NowPlayingIndicator from '@/components/media/NowPlayingIndicator'
import { IconButton } from '@/components/ui/Button'
import { formatDuration } from '@/lib/format'
import { useTranslation } from '@/lib/i18n'
import type { DragRowProps } from '@/lib/useDragReorder'

interface TrackRowProps {
  index: ReactNode
  title: string
  current?: boolean
  playing?: boolean
  disabled?: boolean
  onSelect?: () => void
  cover?: { src?: string | null; updatedAt?: string | number }
  artist?: string
  album?: string
  albumHref?: string
  progress?: number
  showProgress?: boolean
  watched?: boolean
  durationSeconds?: number | null
  note?: ReactNode
  actions?: ReactNode
  wideActions?: boolean
  onToggleWatched?: () => void
  drag?: DragRowProps
  dragging?: boolean
}

export default function TrackRow({
  index,
  title,
  current = false,
  playing = false,
  disabled = false,
  onSelect,
  cover,
  artist,
  album,
  albumHref,
  progress,
  showProgress = false,
  watched = false,
  durationSeconds,
  note,
  actions,
  wideActions = false,
  onToggleWatched,
  drag,
  dragging = false,
}: TrackRowProps) {
  const { t } = useTranslation()
  return (
    <li
      {...drag}
      data-active={current || undefined}
      className={`flex items-center gap-1 px-2 transition ${
        disabled || dragging ? 'opacity-40' : current ? 'bg-primary-tint-10' : 'hover:bg-fill-2'
      }`}
    >
      <button
        type="button"
        disabled={disabled || !onSelect}
        onClick={onSelect}
        className="flex-1 min-w-0 flex items-center gap-2 px-1 py-3 text-left sm:gap-4 sm:px-2"
      >
        <span className="w-5 sm:w-8 flex items-center justify-center body-secondary shrink-0">
          {current ? <NowPlayingIndicator playing={playing} className="text-primary-300" /> : index}
        </span>
        {cover && (
          <MediaCover
            src={cover.src}
            alt=""
            aspect="square"
            thumbWidth={96}
            sizes="40px"
            updatedAt={cover.updatedAt}
            className="w-10 h-10 rounded-md shrink-0"
          />
        )}
        <span className="flex-1 min-w-0">
          <span className={`block truncate ${current ? 'text-primary-300 font-medium' : ''}`}>{title}</span>
          {(artist || album) && (
            <span className="block truncate caption">
              {artist}
              {album && (
                <span className="sm:hidden">
                  {artist ? ', ' : ''}
                  {album}
                </span>
              )}
            </span>
          )}
          {showProgress && (
            <span className="mt-1.5 block h-1 max-w-xs rounded-full overflow-hidden bg-fill-2">
              <span
                className="block h-full bg-primary-500"
                style={{ width: !current && !watched ? `${progress ?? 0}%` : 0 }}
              />
            </span>
          )}
        </span>
      </button>
      {album &&
        (albumHref ? (
          <Link
            href={albumHref}
            className="hidden sm:block body-secondary hover:text-primary-300 transition truncate max-w-[40%] shrink-0"
          >
            {album}
          </Link>
        ) : (
          <span className="hidden sm:block body-secondary truncate max-w-[40%] shrink-0">{album}</span>
        ))}
      {onToggleWatched ? (
        <IconButton
          size="sm"
          shape="circle"
          className="shrink-0"
          aria-label={watched ? t('watched.markUnwatched') : t('watched.markWatched')}
          title={watched ? t('watched.markUnwatched') : t('watched.markWatched')}
          onClick={onToggleWatched}
        >
          {watched ? (
            <FiCheckCircle className="w-4 h-4 text-primary-300" />
          ) : (
            <FiCircle className="w-4 h-4 text-ink-30" />
          )}
        </IconButton>
      ) : (
        watched && <FiCheckCircle className="w-4 h-4 text-primary-300 shrink-0" />
      )}
      <span className={wideActions ? 'hidden sm:contents' : 'contents'}>
        {note ?? (
          <span className="min-w-12 sm:min-w-14 text-right tabular-nums body-secondary shrink-0">
            {durationSeconds != null ? formatDuration(durationSeconds) : ''}
          </span>
        )}
      </span>
      {actions}
    </li>
  )
}
