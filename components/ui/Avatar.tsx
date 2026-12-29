// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Round profile picture of an account, or the start of its name where it has none or the picture does not load
'use client'

import { useState } from 'react'
import { resolveStreamUrl } from '@/lib/api'
import { cn } from '@/lib/cn'

const SIZES = {
  sm: 'w-8 h-8 text-sm',
  md: 'w-9 h-9 text-sm',
  xl: 'w-20 h-20 text-2xl',
}

const TONES = {
  solid: 'bg-primary-600',
  tint: 'bg-primary-tint-20 text-primary-300',
}

// url is the server path of the picture, which needs no token. letters is how much of the name stands in for it
export function Avatar({
  url,
  name,
  letters = 1,
  size = 'md',
  tone = 'tint',
  className,
}: {
  url?: string | null
  name: string
  letters?: 1 | 2
  size?: keyof typeof SIZES
  tone?: keyof typeof TONES
  className?: string
}) {
  const [failed, setFailed] = useState<string | null>(null)
  const shown = url && url !== failed ? url : null
  return (
    <span className={cn('flex shrink-0 items-center justify-center overflow-hidden rounded-full font-semibold uppercase', SIZES[size], TONES[tone], className)}>
      {shown ? (
        // eslint-disable-next-line @next/next/no-img-element -- the server already stores the picture at its final size
        <img src={resolveStreamUrl(shown)} alt="" draggable={false} onError={() => setFailed(shown)} className="h-full w-full object-cover" />
      ) : (
        name.trim().slice(0, letters)
      )}
    </span>
  )
}
