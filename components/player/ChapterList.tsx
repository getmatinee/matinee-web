// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// The player's chapter list, each entry with its seek-preview frame, start time and name
'use client'

import { useEffect, useRef } from 'react'
import TrickplayThumbnail from '@/components/player/TrickplayThumbnail'
import { cn } from '@/lib/cn'
import { chapterIndexAt, chapterThumbnailTime, chapterTitle, type TimelineChapter } from '@/lib/chapters'
import { formatDuration } from '@/lib/format'
import { useTranslation } from '@/lib/i18n'
import type { TrickplayPreview } from '@/lib/trickplay'

export default function ChapterList({
  chapters,
  currentTime,
  previewFor,
  onBroken,
  onSelect,
}: {
  chapters: TimelineChapter[]
  currentTime: number
  previewFor: (fileId: string, localTime: number) => TrickplayPreview | null
  onBroken: (fileId: string, src: string) => void
  onSelect: (start: number) => void
}) {
  const { t } = useTranslation()
  const current = chapterIndexAt(chapters, currentTime)
  const currentRef = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    currentRef.current?.scrollIntoView({ block: 'nearest' })
  }, [])

  return (
    <div>
      <p className="mb-2 caption font-medium">{t('player.chapters')}</p>
      <ul className="space-y-1">
        {chapters.map((chapter, index) => {
          const preview = previewFor(chapter.fileId, chapterThumbnailTime(chapter))
          const active = index === current
          return (
            <li key={`${chapter.fileId}-${chapter.start}`}>
              <button
                ref={active ? currentRef : undefined}
                type="button"
                aria-current={active ? 'true' : undefined}
                onClick={() => onSelect(chapter.start)}
                className={cn(
                  'flex w-full items-center gap-3 rounded-control p-1.5 text-left transition-colors hover:bg-fill-2',
                  active && 'bg-fill-2',
                )}
              >
                <span className="block w-20 shrink-0 overflow-hidden rounded-control bg-fill-3 aspect-video">
                  {preview && (
                    <TrickplayThumbnail preview={preview} onBroken={(src) => onBroken(chapter.fileId, src)} className="w-full" />
                  )}
                </span>
                <span className="min-w-0">
                  <span className={cn('block truncate text-sm', active ? 'font-semibold text-primary-300' : 'text-white')}>
                    {chapterTitle(chapters, index, (number) => t('player.chapterNumber', { number: String(number) }))}
                  </span>
                  <span className="caption tabular-nums">{formatDuration(chapter.start)}</span>
                </span>
              </button>
            </li>
          )
        })}
      </ul>
    </div>
  )
}
