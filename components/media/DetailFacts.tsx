// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Facts line under a detail title, spaced words instead of chips, with the rating and remaining-time pieces

'use client'

import type { ReactNode } from 'react'
import { FiStar } from 'react-icons/fi'
import { ProgressBar } from '@/components/ui/ProgressBar'
import { useDateTimeFormat, useTranslation } from '@/lib/i18n'
import { useMinuteClock } from '@/lib/useMinuteClock'

export function DetailFacts({ children }: { children: ReactNode }) {
  return <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-base text-ink-80 tabular-nums">{children}</div>
}

export function RatingFact({ value }: { value?: number | null }) {
  if (!value) return null
  return (
    <span className="inline-flex items-center gap-1.5 font-semibold text-primary-300">
      <FiStar className="size-4 fill-current" aria-hidden />
      {value.toFixed(1)}
    </span>
  )
}

// Before the first play it answers when the title would be over, once started how much is left
export function TimeLeftFact({
  runtimeSeconds,
  remainingSeconds,
  progressPercent,
  watched,
}: {
  runtimeSeconds: number
  remainingSeconds?: number
  progressPercent?: number
  watched?: boolean
}) {
  const { t } = useTranslation()
  const { formatTime } = useDateTimeFormat()
  const now = useMinuteClock()
  if (watched) return <span className="text-primary-300">{t('detailCommon.watched')}</span>
  const started = (progressPercent ?? 0) > 0 && remainingSeconds !== undefined
  if (started) {
    return (
      <span className="inline-flex items-center gap-3">
        {t('detailCommon.remaining', { minutes: String(Math.max(1, Math.round(remainingSeconds / 60))) })}
        <ProgressBar value={progressPercent ?? 0} height="xs" className="w-20" />
      </span>
    )
  }
  if (runtimeSeconds <= 0) return null
  return <span>{t('detailCommon.endsAt', { time: formatTime(now + runtimeSeconds * 1000) })}</span>
}
