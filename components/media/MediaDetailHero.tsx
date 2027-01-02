// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Head of a detail page, a dark full-width band over a backdrop, or the artwork beside the title without one

'use client'

import Image from 'next/image'
import type { CSSProperties, ReactNode } from 'react'
import { HeroTitle } from '@/components/ui/Typography'
import { usePageTitle } from '@/lib/usePageTitle'
import Overview from '@/components/media/Overview'
import CoverPlaceholder from '@/components/media/CoverPlaceholder'

interface MediaDetailHeroProps {
  title: string
  tagline?: string | null
  subtitle?: ReactNode
  overview?: string | null
  posterUrl?: string | null
  artShape?: 'poster' | 'square'
  artInBand?: boolean
  artPlaceholder?: boolean
  onArtError?: () => void
  backdropUrl?: string | null
  meta?: ReactNode
  aside?: ReactNode
  compact?: boolean
  children?: ReactNode
}

const FADE: CSSProperties = {
  maskImage: 'linear-gradient(to bottom, #000 45%, transparent)',
  WebkitMaskImage: 'linear-gradient(to bottom, #000 45%, transparent)',
}

export default function MediaDetailHero({
  title,
  tagline,
  subtitle,
  overview,
  posterUrl,
  artShape = 'poster',
  artInBand = false,
  artPlaceholder = true,
  onArtError,
  backdropUrl,
  meta,
  aside,
  compact = false,
  children,
}: MediaDetailHeroProps) {
  usePageTitle(title)
  const square = artShape === 'square'
  const art = posterUrl ? (
    <Image src={posterUrl} alt="" fill sizes="224px" className="object-cover object-top" onError={onArtError} unoptimized />
  ) : (
    <CoverPlaceholder />
  )
  const artFrame = (posterUrl || artPlaceholder) && (
    <div
      className={`relative shrink-0 overflow-hidden rounded-card bg-surface-2 ${
        square ? (compact ? 'aspect-square w-40 sm:w-56 lg:w-64' : 'aspect-square w-40 sm:w-48 md:w-56') : 'aspect-[2/3] w-40 sm:w-52'
      }`}
    >
      {art}
    </div>
  )
  const titleBlock = (
    <div className="min-w-0 max-w-4xl space-y-4">
      <div>
        <HeroTitle size={compact ? 'md' : 'lg'} className="break-words">
          {title}
        </HeroTitle>
        {subtitle && <div className="mt-2 text-lg text-ink-80">{subtitle}</div>}
        {tagline && <p className="mt-3 text-lg text-ink-70">{tagline}</p>}
      </div>
      {meta && <div className="space-y-2">{meta}</div>}
      {compact && overview && <Overview text={overview} lines={2} />}
      {children && <div className="pt-2">{children}</div>}
    </div>
  )

  const bleed = '-mx-3 -mt-3 sm:-mx-4 sm:-mt-4 md:-mx-6 md:-mt-6'
  const lightGround = '[[data-theme=light]_&]:bg-background'

  let head: ReactNode
  if (!backdropUrl) {
    head = (
      <section className="flex flex-col gap-6 pt-2 sm:flex-row sm:items-end sm:gap-10">
        {artFrame}
        {titleBlock}
      </section>
    )
  } else if (compact) {
    head = (
      <section className={`theme-dark relative overflow-hidden ${bleed} ${lightGround}`}>
        <div aria-hidden className="absolute inset-0" style={FADE}>
          <Image src={backdropUrl} alt="" fill priority sizes="100vw" className="object-cover object-center" unoptimized />
          <div className="absolute inset-0 bg-scrim-60" />
        </div>
        <div className="relative flex flex-col gap-6 px-3 pb-8 pt-8 sm:flex-row sm:items-end sm:gap-10 sm:px-4 md:px-6 md:pt-20">
          {artInBand && artFrame}
          {titleBlock}
        </div>
      </section>
    )
  } else {
    head = (
      <section
        className={`theme-dark relative ${bleed} md:flex md:min-h-[min(72vh,46rem)] md:items-end md:band-ground ${lightGround}`}
      >
        <div aria-hidden className="relative aspect-video md:absolute md:inset-0 md:aspect-auto" style={FADE}>
          <Image src={backdropUrl} alt="" fill priority sizes="100vw" className="object-cover object-top" unoptimized />
          <div className="absolute inset-0 hidden bg-gradient-to-r from-scrim-80 via-scrim-40 to-transparent md:block" />
        </div>
        <div
          className={`relative px-3 pb-6 sm:px-4 md:px-6 md:pb-8 md:pt-40 ${
            artInBand && artFrame ? 'flex flex-col gap-6 sm:flex-row sm:items-end sm:gap-10' : ''
          }`}
        >
          {artInBand && artFrame}
          {titleBlock}
        </div>
      </section>
    )
  }

  return (
    <>
      {head}
      {((overview && !compact) || aside) && (
        <div className="grid grid-cols-[minmax(0,1fr)] gap-8 lg:grid-cols-[minmax(0,1fr)_20rem] xl:grid-cols-[minmax(0,1fr)_24rem]">
          {overview && !compact ? <Overview text={overview} /> : <div />}
          {aside}
        </div>
      )}
    </>
  )
}
