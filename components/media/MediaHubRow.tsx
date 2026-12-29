// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Horizontally scrollable shelf with a heading and scroll buttons, used for the home page hub rows

'use client'

import { useRef, useState, useEffect, useCallback, ReactNode } from 'react'
import Link from 'next/link'
import { FiChevronLeft, FiChevronRight } from 'react-icons/fi'

import { IconButton } from '@/components/ui/Button'
import { EntityTitle } from '@/components/ui/Typography'
import { cn } from '@/lib/cn'
import { useTranslation } from '@/lib/i18n'
import { POSTER_CARD_GAP, POSTER_CARD_WIDTH, posterCardIntrinsicHeight } from '@/lib/posterLayout'

const SCROLL_AMOUNT = (POSTER_CARD_WIDTH + POSTER_CARD_GAP) * 3

interface MediaHubRowProps {
  title: string
  href?: string
  subtitle?: string
  aspect?: 'poster' | 'square'
  children: ReactNode
}

export default function MediaHubRow({ title, href, subtitle, aspect = 'poster', children }: MediaHubRowProps) {
  const { t } = useTranslation()
  const scrollerRef = useRef<HTMLDivElement>(null)
  const [canScrollLeft, setCanScrollLeft] = useState(false)
  const [canScrollRight, setCanScrollRight] = useState(false)

  const updateScrollButtons = useCallback(() => {
    const el = scrollerRef.current
    if (!el) return
    setCanScrollLeft(el.scrollLeft > 0)
    setCanScrollRight(el.scrollLeft + el.clientWidth < el.scrollWidth - 1)
  }, [])

  useEffect(() => {
    const el = scrollerRef.current
    if (!el) return
    updateScrollButtons()
    el.addEventListener('scroll', updateScrollButtons, { passive: true })
    const ro = new ResizeObserver(updateScrollButtons)
    ro.observe(el)
    return () => {
      el.removeEventListener('scroll', updateScrollButtons)
      ro.disconnect()
    }
  }, [updateScrollButtons, children])

  const scroll = (direction: 'left' | 'right') => {
    const el = scrollerRef.current
    if (!el) return
    el.scrollBy({
      left: direction === 'left' ? -SCROLL_AMOUNT : SCROLL_AMOUNT,
      behavior: 'smooth',
    })
  }

  return (
    <section
      className="min-w-0 w-full"
      style={{ contentVisibility: 'auto', containIntrinsicSize: `auto ${posterCardIntrinsicHeight(aspect) + 56}px` }}
    >
      <div className="flex items-center justify-between mb-4 gap-4">
        <div className="min-w-0">
          {subtitle && <p className="body-secondary">{subtitle}</p>}
          <EntityTitle as="h2">
            {href ? (
              <Link href={href} className="hover:text-primary-300 transition-colors">
                {title}
              </Link>
            ) : (
              title
            )}
          </EntityTitle>
        </div>
        <div className={cn('flex items-center gap-1 shrink-0', !canScrollLeft && !canScrollRight && 'invisible')}>
          <IconButton
            variant="ghost"
            size="md"
            shape="circle"
            onClick={() => scroll('left')}
            disabled={!canScrollLeft}
            aria-label={t('mediaRow.previous')}
            className="disabled:opacity-30 disabled:pointer-events-none"
          >
            <FiChevronLeft className="w-6 h-6" />
          </IconButton>
          <IconButton
            variant="ghost"
            size="md"
            shape="circle"
            onClick={() => scroll('right')}
            disabled={!canScrollRight}
            aria-label={t('mediaRow.next')}
            className="disabled:opacity-30 disabled:pointer-events-none"
          >
            <FiChevronRight className="w-6 h-6" />
          </IconButton>
        </div>
      </div>
      <div
        ref={scrollerRef}
        className="flex items-start overflow-x-auto pb-2 scrollbar-hide"
        style={{ gap: POSTER_CARD_GAP }}
      >
        {children}
      </div>
    </section>
  )
}
