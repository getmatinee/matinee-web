// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Round artist card linking to the artist's album listing

'use client'

import Link from 'next/link'
import { artistPath } from '@/lib/mediaRoutes'
import { useTranslation } from '@/lib/i18n'
import MediaCover from '@/components/media/MediaCover'
import { countText } from '@/lib/countText'

interface ArtistCardProps {
  name: string
  posterUrl?: string
  albumCount?: number
  libraryId?: string
}

export default function ArtistCard({ name, posterUrl, albumCount, libraryId }: ArtistCardProps) {
  const { t } = useTranslation()
  return (
    <Link href={artistPath(name, libraryId)} className="group flex flex-col items-center gap-2 w-28 sm:w-32">
      <MediaCover
        aspect="circle"
        src={posterUrl}
        alt=""
        thumbWidth={320}
        className="w-28 h-28 sm:w-32 sm:h-32 shadow-lg group-hover:ring-2 ring-primary-500 transition"
      />
      <span className="text-sm font-medium text-center line-clamp-2 group-hover:text-primary-300 transition">
        {name}
      </span>
      {albumCount != null && (
        <span className="caption -mt-1">
          {countText(t, 'albums', albumCount)}
        </span>
      )}
    </Link>
  )
}
