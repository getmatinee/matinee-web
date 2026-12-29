// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Keeps one sheet mounted while the visible seek-preview cell moves
'use client'

import { useEffect, useState } from 'react'
import type { TrickplayPreview } from '@/lib/trickplay'

export default function TrickplayThumbnail({ preview, className, onBroken }: {
  preview: TrickplayPreview
  className?: string
  onBroken?: (src: string) => void
}) {
  const [brokenSrc, setBrokenSrc] = useState<string | null>(null)
  const { src, prefetchSrc, width, height, columns, rows, column, row } = preview
  useEffect(() => {
    if (!prefetchSrc) return
    const image = new Image()
    image.src = prefetchSrc
    return () => image.removeAttribute('src')
  }, [prefetchSrc])

  if (brokenSrc === src) return null
  return (
    <span className={`relative block overflow-hidden ${className ?? ''}`} style={{ aspectRatio: `${width} / ${height}` }}>
      {/* eslint-disable-next-line @next/next/no-img-element -- one authenticated sheet serves many preview positions */}
      <img src={src} alt="" draggable={false}
        onError={() => { setBrokenSrc(src); onBroken?.(src) }}
        className="absolute max-w-none"
        style={{ width: `${columns * 100}%`, height: `${rows * 100}%`, left: `${-column * 100}%`, top: `${-row * 100}%` }} />
    </span>
  )
}
