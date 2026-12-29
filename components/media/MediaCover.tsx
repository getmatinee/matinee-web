// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Poster, square or round cover with auth-token URL resolution, the logo placeholder without artwork and a person icon in the round one

'use client'

import { memo } from 'react'
import Image from 'next/image'
import { FiUser } from 'react-icons/fi'
import CoverPlaceholder from '@/components/media/CoverPlaceholder'
import { useAssetSrc } from '@/lib/useAssetSrc'
import { POSTER_CARD_WIDTH } from '@/lib/posterLayout'

type MediaCoverAspect = 'poster' | 'square' | 'circle'

interface MediaCoverProps {
  src?: string | null
  alt: string
  aspect?: MediaCoverAspect
  className?: string

  width?: number
  height?: number
  sizes?: string
  thumbWidth?: number
  updatedAt?: string | number
  eager?: boolean
}

function MediaCover({
  src,
  alt,
  aspect = 'poster',
  className = '',
  width,
  height,
  sizes,
  thumbWidth,
  updatedAt,
  eager = false,
}: MediaCoverProps) {
  const isRound = aspect === 'circle'
  const aspectClass = aspect === 'square' || isRound ? 'aspect-square' : 'aspect-[2/3]'
  const { src: resolvedSrc, onError } = useAssetSrc(src, updatedAt, thumbWidth)

  const sizeStyle =
    width != null && height != null ? { width, height, minWidth: width, minHeight: height } : undefined

  return (
    <div
      className={`relative overflow-hidden bg-surface-2 ${isRound ? 'rounded-full' : ''} ${width == null ? aspectClass : ''} ${className}`}
      style={sizeStyle}
    >
      {resolvedSrc ? (
        width != null && height != null ? (
          <Image
            src={resolvedSrc}
            alt={alt}
            width={width}
            height={height}
            className="object-cover w-full h-full"
            loading={eager ? 'eager' : undefined}
            onError={onError}
            unoptimized
          />
        ) : (
          <Image
            src={resolvedSrc}
            alt={alt}
            fill
            className="object-cover"
            sizes={sizes ?? `${POSTER_CARD_WIDTH}px`}
            loading={eager ? 'eager' : undefined}
            onError={onError}
            unoptimized
          />
        )
      ) : isRound ? (
        <span
          role={alt ? 'img' : undefined}
          aria-label={alt || undefined}
          className="absolute inset-0 flex items-center justify-center"
        >
          <FiUser aria-hidden className="size-[36%] text-ink-30" />
        </span>
      ) : (
        <CoverPlaceholder alt={alt} />
      )}
    </div>
  )
}

export default memo(MediaCover)
