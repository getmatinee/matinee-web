// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Media grid with the alphabet jump bar, jumping through the grid's virtualized scroll API

'use client'

import { useCallback, useEffect, useMemo, useRef, type RefObject, type ReactNode } from 'react'
import { clampJumpIndex, mergeLetterIndex, type ServerLetter } from '@/lib/letterIndex'
import { buildLetterIndex, getRawSortLetter, getSortLetter } from '@/lib/sortLetter'
import type { MediaGridScrollApi } from '@/components/MediaGrid'
import AlphabetJumpBar from './AlphabetJumpBar'

interface JumpableItem {
  id: string
  title: string
}

interface ScrollableMediaLibraryProps {
  items: (JumpableItem | null)[]
  enabled?: boolean
  onPrioritize?: (index: number) => void
  scrollApiRef: RefObject<MediaGridScrollApi | null>
  rawLetters?: boolean
  serverLetters?: ServerLetter[] | null
  children: ReactNode
}

export default function ScrollableMediaLibrary({
  items,
  enabled = true,
  onPrioritize,
  scrollApiRef,
  rawLetters = false,
  serverLetters = null,
  children,
}: ScrollableMediaLibraryProps) {
  const contentRef = useRef<HTMLDivElement>(null)
  const pendingJumpRef = useRef<number | null>(null)

  const letterIndex = useMemo(
    () => mergeLetterIndex(serverLetters, buildLetterIndex(items, rawLetters ? getRawSortLetter : getSortLetter)),
    [items, rawLetters, serverLetters],
  )

  const availableLetters = useMemo(() => new Set(letterIndex.keys()), [letterIndex])

  useEffect(() => {
    const pending = pendingJumpRef.current
    if (pending == null) return
    if (pending >= items.length) {
      pendingJumpRef.current = null
      return
    }
    if (!items[pending]) return
    pendingJumpRef.current = null
    scrollApiRef.current?.scrollToIndex(pending)
  }, [items, scrollApiRef])

  const handleJump = useCallback(
    (letter: string) => {
      const index = clampJumpIndex(letterIndex.get(letter), items.length)
      if (index != null && scrollApiRef.current) {
        // The grid places every slot by index, so the scroll lands on the skeletons right away
        pendingJumpRef.current = items[index] ? null : index
        onPrioritize?.(index)
        scrollApiRef.current.scrollToIndex(index)
        return
      }
      const container = contentRef.current
      if (!container) return
      const target = container.querySelector<HTMLElement>(`[data-sort-letter="${CSS.escape(letter)}"]`)
      if (target) {
        target.scrollIntoView({ behavior: 'smooth', block: 'start' })
      }
    },
    [items, letterIndex, onPrioritize, scrollApiRef],
  )

  return (
    <div className="relative flex">
      <div ref={contentRef} className="flex-1 min-w-0">
        {children}
      </div>
      {enabled && (
        <div className="hidden lg:block sticky top-4 self-start shrink-0 pl-4">
          <AlphabetJumpBar availableLetters={availableLetters} onJump={handleJump} />
        </div>
      )}
    </div>
  )
}
