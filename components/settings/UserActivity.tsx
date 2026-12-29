// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Admin user activity statistics with watch time, play counts, the media-type mix, top titles and per-user history
'use client'

import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { FiAlertCircle, FiBarChart2 } from 'react-icons/fi'
import { api, resolveAssetUrl } from '@/lib/api'
import { getApiErrorMessage } from '@/lib/apiError'
import { useDateTimeFormat, useTranslation } from '@/lib/i18n'
import { useToast } from '@/lib/useToast'
import { groupSeconds, type GroupSeconds } from '@/lib/activityColors'
import CoverPlaceholder from '@/components/media/CoverPlaceholder'
import { PageFilters } from '@/components/settings/PageFilters'
import { SettingsSection } from '@/components/ui/Settings'
import { EmptyState } from '@/components/ui/EmptyState'
import { Select } from '@/components/ui/Input'
import { Avatar } from '@/components/ui/Avatar'
import { Badge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { DisclosureRow } from '@/components/ui/Disclosure'
import { Readout } from '@/components/ui/Readout'
import { SubHeading } from '@/components/ui/Typography'
import { formatDuration, formatHours } from '@/lib/format'
import { playedDetail } from '@/lib/playedDetail'
import { mediaDetailPath } from '@/lib/mediaRoutes'

interface UserStats {
  user_id: string
  username: string
  first_name: string
  avatar_url?: string | null
  watched_seconds: number
  play_count: number
  last_played_at: string | null
  type_seconds: Record<string, number>
}

interface TopTitle {
  media_id: string
  title: string
  poster_url: string
  media_type: string
  play_count: number
  watched_seconds: number
  unique_users: number
}

interface StatsBundle {
  window_days: number
  total_watched_seconds: number
  total_plays: number
  active_users: number
  users: UserStats[]
  top_movies: TopTitle[]
  top_series: TopTitle[]
  type_totals: Record<string, number>
}

interface HistoryItem {
  id: string
  started_at: string
  ended_at: string
  watched_seconds: number
  position_seconds: number
  completed: boolean
  media_type: string
  media_id: string
  title: string
  poster_url: string
  file_title: string
  duration_seconds: number
  season_number?: number
  episode_number?: number
  episode_title?: string
}

type WindowDays = 7 | 30 | 0

const HISTORY_PAGE = 5

function TypeMixBar({ groups }: { groups: GroupSeconds[] }) {
  const total = groups.reduce((acc, g) => acc + g.seconds, 0)
  if (total <= 0) return null
  return (
    <span className="flex h-2 w-full overflow-hidden rounded-full bg-fill">
      {groups.map((g) => (
        <span key={g.key} style={{ width: `${(g.seconds / total) * 100}%`, backgroundColor: g.color }} />
      ))}
    </span>
  )
}

function TopTitlesList({ titles, viewersLabel }: { titles: TopTitle[]; viewersLabel: (count: number) => string }) {
  const { t, languageTag } = useTranslation()
  if (titles.length === 0) {
    return <p className="body-secondary">{t('activity.noActivity')}</p>
  }
  return (
    <div className="divide-y divide-line-subtle">
      {titles.map((title, rank) => {
        const poster = resolveAssetUrl(title.poster_url, undefined, undefined, 120)
        return (
          <Link
            key={title.media_id}
            href={mediaDetailPath(title.media_type, title.media_id)}
            className="py-2.5 px-2 flex items-center gap-3 rounded-control transition hover:bg-fill"
          >
            <span className="w-5 body-secondary tabular-nums shrink-0">{rank + 1}</span>
            {poster ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={poster} alt="" width={32} height={48} className="h-12 w-8 rounded-control object-cover shrink-0" />
            ) : (
              <span className="relative h-12 w-8 rounded-control bg-fill shrink-0">
                <CoverPlaceholder />
              </span>
            )}
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium">{title.title}</p>
              <p className="caption">
                {t('activity.plays')}: {title.play_count}, {formatHours(title.watched_seconds, languageTag)}, {viewersLabel(title.unique_users)}
              </p>
            </div>
          </Link>
        )
      })}
    </div>
  )
}

function HistoryRow({ item }: { item: HistoryItem }) {
  const { t } = useTranslation()
  const { formatDateTime, formatTime: formatClock } = useDateTimeFormat()
  const poster = resolveAssetUrl(item.poster_url, undefined, undefined, 120)
  const detail = playedDetail(item)
  return (
    <Link
      href={mediaDetailPath(item.media_type, item.media_id)}
      className="py-2 px-2 flex items-center gap-3 rounded-control transition hover:bg-fill"
    >
      {poster ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={poster} alt="" width={28} height={40} className="h-10 w-7 rounded-control object-cover shrink-0" />
      ) : (
        <span className="relative h-10 w-7 rounded-control bg-fill shrink-0">
          <CoverPlaceholder />
        </span>
      )}
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm">
          {item.title}
          {detail && <span className="caption">, {detail}</span>}
        </p>
        <p className="caption">
          {formatDateTime(item.started_at)}-{formatClock(item.ended_at)}
          <span className="ml-2">{t('activity.playedFor', { duration: formatDuration(item.watched_seconds) })}</span>
        </p>
      </div>
      {item.completed && <Badge>{t('activity.finished')}</Badge>}
    </Link>
  )
}

function UserRow({
  user,
  expanded,
  history,
  visibleCount,
  onToggle,
  onShowMore,
}: {
  user: UserStats
  expanded: boolean
  history: HistoryItem[] | undefined
  visibleCount: number
  onToggle: () => void
  onShowMore: () => void
}) {
  const { t, languageTag } = useTranslation()
  const { formatDateTime } = useDateTimeFormat()
  return (
    <div>
      <DisclosureRow open={expanded} onClick={onToggle}>
        <Avatar url={user.avatar_url} name={user.first_name || user.username} />
        <span className="min-w-0 flex-1 block">
          <span className="block text-sm truncate">
            <span className="font-medium">{user.username}</span>
            {user.last_played_at && (
              <span className="caption tabular-nums">
                {', '}
                {t('activity.lastPlayed')}: {formatDateTime(user.last_played_at)}
              </span>
            )}
          </span>
          <span className="block mt-1.5 max-w-xs">
            <TypeMixBar groups={groupSeconds(user.type_seconds)} />
          </span>
        </span>
        <span className="text-right shrink-0 block">
          <span className="block text-sm tabular-nums">{formatHours(user.watched_seconds, languageTag)}</span>
          <span className="block caption tabular-nums">
            {t('activity.plays')}: {user.play_count}
          </span>
        </span>
      </DisclosureRow>
      {expanded && (
        <div className="pb-3 pl-12">
          {history === undefined ? (
            <div className="h-16 rounded-control bg-fill animate-pulse" />
          ) : history.length === 0 ? (
            <p className="body-secondary">{t('activity.noActivity')}</p>
          ) : (
            <>
              <div className="divide-y divide-line-subtle">
                {history.slice(0, visibleCount).map((item) => (
                  <HistoryRow key={item.id} item={item} />
                ))}
              </div>
              {history.length > visibleCount && (
                <Button variant="secondary" size="sm" className="mt-3" onClick={onShowMore}>
                  {t('common.showMore')}
                </Button>
              )}
            </>
          )}
        </div>
      )}
    </div>
  )
}

export default function UserActivity({ filters }: { filters: HTMLElement | null }) {
  const { t, languageTag } = useTranslation()
  const toast = useToast()
  const [days, setDays] = useState<WindowDays>(7)
  const [data, setData] = useState<StatsBundle | null>(null)
  const [loadError, setLoadError] = useState('')
  const [reloadKey, setReloadKey] = useState(0)
  const [expandedUser, setExpandedUser] = useState<string | null>(null)
  const [histories, setHistories] = useState<Record<string, HistoryItem[]>>({})
  const [visibleCounts, setVisibleCounts] = useState<Record<string, number>>({})

  useEffect(() => {
    let alive = true
    setData(null)
    setLoadError('')
    setExpandedUser(null)
    setVisibleCounts({})
    api
      .get(`/admin/activity/user-stats?days=${days}`)
      .then(({ data }) => alive && setData(data))
      .catch((err) => alive && setLoadError(getApiErrorMessage(err, t('common.error'))))
    return () => {
      alive = false
    }
  }, [days, reloadKey, t])

  const toggleUser = (userId: string) => {
    const next = expandedUser === userId ? null : userId
    setExpandedUser(next)
    if (!next) return
    const cacheKey = `${next}:${days}`
    if (histories[cacheKey]) return
    api
      .get(`/admin/activity/user-stats/${next}/history?days=${days}&limit=200`)
      .then(({ data }) => setHistories((prev) => ({ ...prev, [cacheKey]: data?.items ?? [] })))
      .catch(() => {
        setExpandedUser((current) => (current === next ? null : current))
        toast.error('common.error')
      })
  }

  const windows = [
    { id: 7, label: t('activity.window7') },
    { id: 30, label: t('activity.window30') },
    { id: 0, label: t('activity.windowAll') },
  ]

  const viewersLabel = (count: number) => (count === 1 ? t('activity.viewersOne') : t('activity.viewers', { count: String(count) }))

  const users = data?.users ?? []
  const topMovies = data?.top_movies ?? []
  const topSeries = data?.top_series ?? []
  const typeTotals = data?.type_totals
  const typeGroups = useMemo(() => groupSeconds(typeTotals ?? {}), [typeTotals])
  const empty = data !== null && data.total_plays === 0

  const tiles = data
    ? [
        { label: t('activity.hoursWatched'), value: formatHours(data.total_watched_seconds, languageTag) },
        { label: t('activity.plays'), value: String(data.total_plays) },
        { label: t('activity.activeUsers'), value: String(data.active_users) },
      ]
    : []

  return (
    <>
      <PageFilters slot={filters}>
        <Select fullWidth={false} aria-label={t('activity.period')} value={days} onChange={(e) => setDays(Number(e.target.value) as WindowDays)}>
          {windows.map((option) => (
            <option key={option.id} value={option.id}>{option.label}</option>
          ))}
        </Select>
      </PageFilters>

      <SettingsSection plain>
        {loadError ? (
          <EmptyState icon={<FiAlertCircle className="w-8 h-8" />}>
            <p>{loadError}</p>
            <Button variant="secondary" size="sm" className="mt-4" onClick={() => setReloadKey((k) => k + 1)}>
              {t('common.retry')}
            </Button>
          </EmptyState>
        ) : !data ? (
          <div className="h-40 rounded-card bg-fill animate-pulse" />
        ) : empty ? (
          <EmptyState icon={<FiBarChart2 className="w-8 h-8" />}>{t('activity.noActivity')}</EmptyState>
        ) : (
          <Readout items={tiles} columns={3} />
        )}
      </SettingsSection>

      {data && !empty && (
        <>
          <SettingsSection plain title={t('activity.typeMix')}>
            <div>
              <TypeMixBar groups={typeGroups} />
              <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1.5">
                {typeGroups.map((g) => (
                  <span key={g.key} className="flex items-center gap-1.5 caption">
                    <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: g.color }} />
                    {t(g.labelKey)}
                    <span className="tabular-nums">{formatHours(g.seconds, languageTag)}</span>
                  </span>
                ))}
              </div>
            </div>
          </SettingsSection>

          <SettingsSection title={t('activity.byUser')}>
            <div className="divide-y divide-line">
              {users.map((user) => {
                const cacheKey = `${user.user_id}:${days}`
                return (
                  <UserRow
                    key={user.user_id}
                    user={user}
                    expanded={expandedUser === user.user_id}
                    history={histories[cacheKey]}
                    visibleCount={visibleCounts[cacheKey] ?? HISTORY_PAGE}
                    onToggle={() => toggleUser(user.user_id)}
                    onShowMore={() =>
                      setVisibleCounts((prev) => ({ ...prev, [cacheKey]: (prev[cacheKey] ?? HISTORY_PAGE) + HISTORY_PAGE }))
                    }
                  />
                )
              })}
            </div>
          </SettingsSection>

          <SettingsSection plain title={t('activity.topTitles')}>
            <div className="grid sm:grid-cols-2 gap-6">
              <div>
                <SubHeading className="mb-2">{t('activity.topMovies')}</SubHeading>
                <TopTitlesList titles={topMovies} viewersLabel={viewersLabel} />
              </div>
              <div>
                <SubHeading className="mb-2">{t('activity.topSeries')}</SubHeading>
                <TopTitlesList titles={topSeries} viewersLabel={viewersLabel} />
              </div>
            </div>
          </SettingsSection>
        </>
      )}
    </>
  )
}
