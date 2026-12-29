// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Card cover for playlists and lists, a 2x2 mosaic, a single cover or the icon tile as coverSelection decides
'use client'

import type { ReactNode } from 'react'
import MediaCover from '@/components/media/MediaCover'
import { IconTile } from '@/components/media/IconTile'
import { coverSelection } from '@/lib/coverMosaic'
import { cn } from '@/lib/cn'

interface CoverMosaicProps {
  coverUrls?: ReadonlyArray<string | null | undefined> | null
  overrideUrl?: string | null
  alt: string
  aspect?: 'poster' | 'square'
  icon: ReactNode
  className?: string
}

export default function CoverMosaic({
  coverUrls,
  overrideUrl,
  alt,
  aspect = 'square',
  icon,
  className,
}: CoverMosaicProps) {
  const covers = coverSelection(overrideUrl, coverUrls)
  if (covers.length === 4) {
    return (
      <span className={cn('grid grid-cols-2 rounded-card overflow-hidden', className)}>
        {covers.map((url, i) => (
          <MediaCover key={url} src={url} alt={i === 0 ? alt : ''} aspect={aspect} thumbWidth={240} sizes="90px" />
        ))}
      </span>
    )
  }
  if (covers.length === 1) {
    return (
      <MediaCover
        src={covers[0]}
        alt={alt}
        aspect={aspect}
        thumbWidth={480}
        sizes="165px"
        className={cn('rounded-card', className)}
      />
    )
  }
  return (
    <IconTile
      icon={icon}
      className={cn('w-full', aspect === 'square' ? 'aspect-square' : 'aspect-[2/3]', className)}
    />
  )
}
