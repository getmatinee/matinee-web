// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Genres of a detail page as one line of text, each opening the item's library filtered by that genre

'use client'

import { Fragment } from 'react'
import Link from 'next/link'
import { libraryDetailPath } from '@/lib/mediaRoutes'

interface GenreLinksProps {
  genres?: Array<{ id: string; name: string }> | null
  libraryId?: string | null
}

export default function GenreLinks({ genres, libraryId }: GenreLinksProps) {
  if (!genres || genres.length === 0) return null
  return (
    <p className="text-ink-80">
      {genres.map((genre, i) => (
        <Fragment key={genre.id}>
          {i > 0 && ', '}
          {libraryId ? (
            <Link
              href={libraryDetailPath(libraryId, { genre: genre.name })}
              className="underline-offset-4 decoration-line-strong hover:text-primary-300 hover:underline"
            >
              {genre.name}
            </Link>
          ) : (
            genre.name
          )}
        </Fragment>
      ))}
    </p>
  )
}
