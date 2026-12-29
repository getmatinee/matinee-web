// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// MediaCover framed with the shared hover scrim, watched badge and progress bar, with extra overlays as children
'use client'

import type { ReactNode } from 'react'
import { FiCheckCircle, FiEdit2, FiX } from 'react-icons/fi'
import { cn } from '@/lib/cn'
import { IconButton } from '@/components/ui/Button'
import MediaCover from '@/components/media/MediaCover'

interface PosterFrameProps {
  src?: string | null
  alt: string
  aspect?: 'poster' | 'square'
  updatedAt?: string | number
  thumbWidth?: number
  sizes?: string
  eager?: boolean
  watched?: boolean
  progress?: number
  scrim?: boolean
  onEdit?: () => void
  editLabel?: string
  onRemove?: () => void
  removeLabel?: string
  className?: string
  children?: ReactNode
}

export default function PosterFrame({
  src,
  alt,
  aspect = 'poster',
  updatedAt,
  thumbWidth = 480,
  sizes = '165px',
  eager,
  watched = false,
  progress = 0,
  scrim = true,
  onEdit,
  editLabel,
  onRemove,
  removeLabel,
  className = '',
  children,
}: PosterFrameProps) {
  const inProgress = !watched && progress > 0
  return (
    <div className={cn('relative rounded-card overflow-hidden', className)}>
      <MediaCover
        src={src}
        alt={alt}
        aspect={aspect}
        updatedAt={updatedAt}
        thumbWidth={thumbWidth}
        sizes={sizes}
        eager={eager}
        className="group-hover:scale-105 transition-transform will-change-transform"
      />
      {scrim && (
        <div className="absolute inset-0 bg-transparent group-hover:bg-scrim-40 transition-colors pointer-events-none" />
      )}
      {watched && (
        <div className="absolute bottom-2 left-2 w-5 h-5 rounded-full bg-primary-500 flex items-center justify-center shadow-lg">
          <FiCheckCircle className="w-3.5 h-3.5 text-white" />
        </div>
      )}
      {inProgress && (
        <div className="absolute bottom-0 left-0 right-0 h-1 bg-scrim-60">
          <div className="h-full bg-primary-500 transition-all" style={{ width: `${Math.min(progress, 100)}%` }} />
        </div>
      )}
      {onEdit && (
        <span className="hidden [@media(hover:hover)]:contents">
          <IconButton
            variant="on-art"
            size="sm"
            aria-label={editLabel}
            onClick={(e) => {
              e.preventDefault()
              e.stopPropagation()
              onEdit()
            }}
            className="absolute bottom-2 right-2 z-20 transition-opacity [@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-hover:opacity-100 [@media(hover:hover)]:focus-visible:opacity-100"
          >
            <FiEdit2 className="w-3.5 h-3.5" />
          </IconButton>
        </span>
      )}
      {onRemove && (
        <IconButton
          variant="on-art"
          size="sm"
          aria-label={removeLabel}
          title={removeLabel}
          onClick={(e) => {
            e.preventDefault()
            e.stopPropagation()
            onRemove()
          }}
          className="absolute top-2 right-2 z-20 transition-opacity [@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-hover:opacity-100 [@media(hover:hover)]:focus-visible:opacity-100"
        >
          <FiX className="w-3.5 h-3.5" />
        </IconButton>
      )}
      {children}
    </div>
  )
}
