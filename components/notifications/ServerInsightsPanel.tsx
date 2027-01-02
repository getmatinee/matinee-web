// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Admin top-bar panel with the people who are playing something, and the server's load below them

'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { FiServer } from 'react-icons/fi'
import { anyonePlaying, livePosition, nowPlayingRowKey, useInsightsFeed, viewersLabel, type NowPlayingEntry } from '@/lib/insightsFeed'
import { playedDetail } from '@/lib/playedDetail'
import { mediaDetailPath } from '@/lib/mediaRoutes'
import { formatBytes, formatDuration, formatPercent, formatUptime } from '@/lib/format'
import { useTranslation } from '@/lib/i18n'
import { EmptyState } from '@/components/ui/EmptyState'
import { Popover, PopoverTrigger, popoverFooterClass, popoverRowClass } from '@/components/ui/Popover'
import { ProgressBar } from '@/components/ui/ProgressBar'
import NowPlayingIndicator from '@/components/media/NowPlayingIndicator'
import PosterFrame from '@/components/media/PosterFrame'

interface ServerInsightsPanelProps {
  open: boolean
  onOpenChange: (open: boolean) => void
}

export default function ServerInsightsPanel({ open, onOpenChange }: ServerInsightsPanelProps) {
  const { t, languageTag } = useTranslation()
  const { activeStreams: watching, server: stats, nowPlaying } = useInsightsFeed(true)
  const [now, setNow] = useState(() => Date.now())

  useEffect(() => {
    if (!open || nowPlaying.length === 0) return
    setNow(Date.now())
    const tick = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(tick)
  }, [open, nowPlaying.length])

  return (
    <Popover
      open={open}
      onOpenChange={onOpenChange}
      title={t('activity.whoIsWatching')}
      trigger={
        <PopoverTrigger open={open} onClick={() => onOpenChange(!open)} title={t('serverInsights.title')} className={watching > 0 ? 'px-2.5' : ''}>
          {watching > 0 ? (
            <>
              <NowPlayingIndicator playing={anyonePlaying(nowPlaying)} className="text-primary-300" />
              <span className="tabular-nums lg:hidden">{watching}</span>
              <span className="hidden tabular-nums lg:inline">{viewersLabel(watching, nowPlaying, t)}</span>
            </>
          ) : (
            <FiServer className="size-[18px]" />
          )}
        </PopoverTrigger>
      }
      footer={
        <Link
          href="/settings/insights"
          onClick={() => onOpenChange(false)}
          className={popoverFooterClass}
        >
          <span className="caption tabular-nums">
            {stats
              ? t('serverInsights.summary', {
                  cpu: stats.cpu_percent != null ? formatPercent(stats.cpu_percent, languageTag) : '-',
                  memory: stats.memory_used_mb != null ? formatBytes(stats.memory_used_mb * 1024 * 1024, { decimals: 1 }) : '-',
                  uptime: formatUptime(stats.uptime_seconds),
                })
              : t('common.loading')}
          </span>
          <span className="shrink-0 text-sm font-medium text-ink-80">{t('settingsTabs.insights')}</span>
        </Link>
      }
    >
      {nowPlaying.length === 0 ? (
        <EmptyState className="px-4 pb-6 pt-3">{t('activity.nobodyWatching')}</EmptyState>
      ) : (
        <div className="pb-1.5">
          {nowPlaying.map((entry) => (
            <ViewerRow key={nowPlayingRowKey(entry)} entry={entry} now={now} onOpen={() => onOpenChange(false)} />
          ))}
        </div>
      )}
    </Popover>
  )
}

function ViewerRow({ entry, now, onOpen }: { entry: NowPlayingEntry; now: number; onOpen: () => void }) {
  const { t } = useTranslation()
  const position = livePosition(entry, now)
  const detail = playedDetail(entry)
  const minutesLeft = Math.max(1, Math.round((entry.duration_seconds - position) / 60))
  return (
    <Link href={mediaDetailPath(entry.media_type, entry.media_id)} onClick={onOpen} className={popoverRowClass}>
      <span className="flex w-11 shrink-0 justify-center">
        <PosterFrame
          src={entry.poster_url}
          alt=""
          aspect={entry.square_poster ? 'square' : 'poster'}
          scrim={false}
          thumbWidth={160}
          sizes="44px"
          className="w-full rounded-control"
        />
      </span>
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-semibold">{entry.title}</p>
        {detail && <p className="truncate text-sm text-ink-80">{detail}</p>}
        <p className="caption truncate">
          {[entry.first_name || entry.username, entry.device, entry.paused && t('scheduledJobs.paused').toLowerCase()].filter(Boolean).join(', ')}
        </p>
        {entry.duration_seconds > 0 ? (
          <div className="mt-1.5 flex items-center gap-3">
            <ProgressBar value={(position / entry.duration_seconds) * 100} height="xs" className={`flex-1 ${entry.paused ? 'opacity-40' : ''}`} />
            <span className="caption shrink-0 tabular-nums">{t('detailCommon.remaining', { minutes: String(minutesLeft) })}</span>
          </div>
        ) : (
          <p className="caption tabular-nums">{formatDuration(position)}</p>
        )}
      </div>
    </Link>
  )
}
