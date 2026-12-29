// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Admin activity dashboard with failed scans, live playbacks, the load of the server, the transfer rate of the last hour and the size of each library

'use client'

import { useCallback, useEffect, useRef, useState, type ComponentProps, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react'
import Link from 'next/link'
import { FiAlertTriangle, FiChevronRight, FiPause, FiSquare } from 'react-icons/fi'
import { api, getApiBaseUrl, getAssetToken, resolveAssetUrl } from '@/lib/api'
import { getApiErrorMessage } from '@/lib/apiError'
import { ACTIVITY_COLORS } from '@/lib/activityColors'
import { megabits, rateAxisTop } from '@/lib/bandwidth'
import { countText } from '@/lib/countText'
import { dayLabel } from '@/lib/dayGroups'
import { failedScans } from '@/lib/failedScans'
import { formatBytes, formatCelsius, formatDuration, formatPercent, formatUptime } from '@/lib/format'
import { BandwidthPoint, NowPlayingEntry, livePosition, nowPlayingRowKey, useInsightsFeed } from '@/lib/insightsFeed'
import { useDateTimeFormat, useTranslation } from '@/lib/i18n'
import { useJobsFeed } from '@/lib/jobsFeed'
import { mediaDetailPath } from '@/lib/mediaRoutes'
import { isAudioType, libraryContents } from '@/lib/mediaTypes'
import { coverAspect } from '@/lib/posterLayout'
import { streamModeText } from '@/lib/streamMode'
import { trickplayPreview, type TrickplayManifest } from '@/lib/trickplay'
import { pollTrickplay } from '@/lib/trickplayPoll'
import { useToast } from '@/lib/useToast'
import { useConfirm } from '@/contexts/ConfirmContext'
import TrickplayThumbnail from '@/components/player/TrickplayThumbnail'
import CoverPlaceholder from '@/components/media/CoverPlaceholder'
import NowPlayingTitle from '@/components/media/NowPlayingTitle'
import { RetryAlert } from '@/components/ui/Alert'
import { Avatar } from '@/components/ui/Avatar'
import { IconButton } from '@/components/ui/Button'
import { ProgressBar } from '@/components/ui/ProgressBar'
import { SectionHeading } from '@/components/ui/Typography'

const MIB = 1024 * 1024

interface ServerStatistics {
  libraries: Array<{ id: string; name: string; type: string; media_counts: Record<string, number>; episodes: number; files: number; size_bytes: number }>
  media_free_bytes: number
  media_total_bytes: number
}

// Shows the trickplay thumbnail nearest the current position, refreshed by the stats feed
function StreamPreview({ entry, position }: { entry: NowPlayingEntry; position: number }) {
  const audio = isAudioType(entry.media_type)
  const square = coverAspect(entry) === 'square'
  // Null shows the poster until the previews are ready. The row key carries the file id, so a new file remounts
  const [manifest, setManifest] = useState<TrickplayManifest | null>(null)
  // Sets rebuilt while the row is open stop serving its sheets, so the poster takes over
  const [previewBroken, setPreviewBroken] = useState(false)

  useEffect(() => {
    if (audio) return
    return pollTrickplay(
      async (signal) => (await api.get(`/trickplay/${entry.media_file_id}/manifest`, { signal, noCache: true })).data,
      setManifest,
    )
  }, [entry.media_file_id, audio])

  if (!audio && manifest && !previewBroken) {
    const preview = trickplayPreview(manifest, entry.media_file_id, position, getAssetToken(), getApiBaseUrl())
    if (preview) {
      return (
        <span className="relative shrink-0">
          <TrickplayThumbnail preview={preview} onBroken={() => setPreviewBroken(true)} className="w-20 sm:w-44 rounded-control bg-scrim-40" />
          {entry.paused && <PausedOverlay />}
        </span>
      )
    }
  }

  const poster = resolveAssetUrl(entry.poster_url || undefined, undefined, undefined, 240)
  const frame = `${square ? 'w-14 sm:w-[99px]' : 'w-10 sm:w-[70px]'} h-14 sm:h-[99px] rounded-control`
  return (
    <span className="relative shrink-0">
      {poster ? (
        // eslint-disable-next-line @next/next/no-img-element -- token-authed asset URL
        <img src={poster} alt="" width={square ? 99 : 70} height={99} className={`${frame} object-cover bg-scrim-40`} />
      ) : (
        <span className={`relative block ${frame} bg-surface-2`}>
          <CoverPlaceholder />
        </span>
      )}
      {entry.paused && <PausedOverlay />}
    </span>
  )
}

function PausedOverlay() {
  return (
    <span className="absolute inset-0 flex items-center justify-center rounded-control bg-scrim-50">
      <FiPause className="w-6 h-6 text-ink-90" />
    </span>
  )
}

function Block({ title, aside, children }: { title: string; aside?: ReactNode; children: ReactNode }) {
  return (
    <section>
      <div className="mb-3 flex items-baseline justify-between gap-4">
        <SectionHeading>{title}</SectionHeading>
        {aside && <span className="caption shrink-0 tabular-nums">{aside}</span>}
      </div>
      {children}
    </section>
  )
}

function meterTone(share: number, warnAt: number): string {
  if (share >= 95) return 'bg-danger-500'
  return share >= warnAt ? 'bg-warning-500' : 'bg-primary-500'
}

function ServerFact({ label, value, note, share, warnAt = 75 }: { label: string; value: string; note?: string; share?: number | null; warnAt?: number }) {
  return (
    <div className="min-w-0">
      <p className="caption truncate" title={label}>{label}</p>
      <p className="mt-0.5 truncate text-xl font-semibold tabular-nums">{value}</p>
      {share != null && <ProgressBar value={share} height="xs" className="mt-2" barClassName={meterTone(share, warnAt)} />}
      {note && <p className="caption mt-2">{note}</p>}
    </div>
  )
}

export default function ActivityOverview({ onOpenJob }: { onOpenJob: (jobId: string) => void }) {
  const { t, languageTag } = useTranslation()
  const format = useDateTimeFormat()
  const confirm = useConfirm()
  const toast = useToast()
  const { server: stats, nowPlaying, bandwidth, gpu } = useInsightsFeed(true)
  const { jobs } = useJobsFeed(true)
  const [statistics, setStatistics] = useState<ServerStatistics | null>(null)
  const [statisticsError, setStatisticsError] = useState('')
  const [now, setNow] = useState(() => Date.now())

  const loadStatistics = useCallback(async () => {
    setStatisticsError('')
    try {
      const { data } = await api.get('/admin/server/statistics')
      setStatistics(data)
    } catch (err) {
      setStatisticsError(getApiErrorMessage(err, t('common.error')))
    }
  }, [t])

  useEffect(() => {
    void loadStatistics()
  }, [loadStatistics])

  useEffect(() => {
    const tick = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(tick)
  }, [])

  const size = (bytes: number) => formatBytes(bytes, { locale: languageTag, decimals: 1 })
  const percent = (share: number) => formatPercent(share, languageTag)

  const facts: ComponentProps<typeof ServerFact>[] = []
  if (stats) {
    const cpu = stats.cpu_percent
    facts.push({ label: t('serverInsights.cpu'), value: cpu == null ? '-' : percent(cpu), share: cpu, note: cpu == null ? undefined : t('activity.allCores') })
    if (stats.memory_used_mb != null && stats.memory_total_mb) {
      facts.push({
        label: t('serverInsights.memory'),
        value: size(stats.memory_used_mb * MIB),
        share: (stats.memory_used_mb / stats.memory_total_mb) * 100,
        note: t('activity.ofTotal', { total: size(stats.memory_total_mb * MIB) }),
      })
    }
  }
  if (gpu?.available) {
    const loads = [gpu.gpu_util, gpu.enc_util, gpu.dec_util].filter((load) => load != null)
    const busiest = loads.length > 0 ? Math.max(...loads) : null
    const engines = busiest ? t('activity.gpuEngines', { encoder: percent(gpu.enc_util ?? 0), decoder: percent(gpu.dec_util ?? 0) }) : ''
    const temperature = gpu.temp_c != null ? formatCelsius(gpu.temp_c, languageTag) : ''
    facts.push({
      label: gpu.name?.replace(/^NVIDIA /, '') || 'GPU',
      value: busiest == null ? '-' : busiest > 0 ? percent(busiest) : t('activity.idle'),
      share: busiest,
      note: engines || temperature || (busiest == null ? t('activity.gpuNoMetrics') : ''),
    })
  }
  if (statistics && statistics.media_total_bytes > 0) {
    const { media_free_bytes: free, media_total_bytes: total } = statistics
    facts.push({
      label: t('activity.mediaStorage'),
      value: t('activity.freeSpace', { size: size(free) }),
      share: ((total - free) / total) * 100,
      warnAt: 90,
      note: t('activity.ofTotal', { total: size(total) }),
    })
  }

  const failed = failedScans(jobs)
  const sent = bandwidth.reduce((sum, point) => sum + point.bytes, 0)
  const libraries = [...(statistics?.libraries ?? [])].sort((a, b) => b.size_bytes - a.size_bytes)

  // The row ends on the server and the player learns of it at its next report, so the list only follows the feed
  const stopPlayback = async (entry: NowPlayingEntry) => {
    const name = entry.first_name || entry.username
    if (!(await confirm({ title: t('activity.stopConfirm', { name }), message: t('activity.stopConfirmHint'), confirmLabel: t('activity.stopPlayback'), tone: 'danger' }))) return
    try {
      await api.post('/admin/activity/stop', { user_id: entry.user_id, media_file_id: entry.media_file_id })
      toast.successMessage(t('activity.stopped'))
    } catch (error) {
      toast.errorMessage(getApiErrorMessage(error, t('activity.stopFailed')))
    }
  }

  return (
    <div className="space-y-10">
      {failed.length > 0 && (
        <Block title={t('activity.needsAttention')}>
          <ul>
            {failed.map((job) => (
              <li key={job.id}>
                <button
                  type="button"
                  onClick={() => onOpenJob(job.id)}
                  className="-mx-2 flex w-[calc(100%+1rem)] items-center gap-3 rounded-control px-2 py-2.5 text-left transition hover:bg-fill"
                >
                  <FiAlertTriangle className="h-5 w-5 shrink-0 text-warning-300" />
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-medium">{t('activity.scanFailed', { library: job.library_name || job.library_id })}</span>
                    <span className="caption block">
                      {dayLabel(format.dayKey(job.created_at), format, t, now)}, {format.formatTime(job.created_at)}
                    </span>
                  </span>
                  <FiChevronRight className="shrink-0 text-ink-50" />
                </button>
              </li>
            ))}
          </ul>
        </Block>
      )}

      {nowPlaying.length > 0 && (
        <Block title={t('activity.whoIsWatching')}>
          <div className="space-y-1">
            {nowPlaying.map((e) => {
              const pos = livePosition(e, now)
              const progress = e.duration_seconds > 0 ? Math.min(100, (pos / e.duration_seconds) * 100) : 0
              const mode = e.stream ? streamModeText(e.stream, t, languageTag) : ''
              return (
                <div key={nowPlayingRowKey(e)} className="-mx-2 flex items-center gap-2 sm:gap-3">
                  {/* The stop button stays outside the link, since a button inside an anchor is invalid markup */}
                  <Link
                    href={mediaDetailPath(e.media_type, e.media_id)}
                    className="flex min-w-0 flex-1 items-center gap-3 rounded-control px-2 py-2 transition hover:bg-fill"
                  >
                    <StreamPreview entry={e} position={pos} />
                    <Avatar url={e.avatar_url} name={e.first_name || e.username} className="hidden sm:flex" />
                    <div className="min-w-0 flex-1">
                      <NowPlayingTitle entry={e} name={e.first_name || e.username} className="text-sm" />
                      {mode && <p className="caption mt-0.5 line-clamp-2">{mode}</p>}
                      <div className="mt-1.5 flex items-center gap-2">
                        <ProgressBar value={progress} height="xs" className="flex-1" />
                        <span className="caption shrink-0 tabular-nums">
                          {formatDuration(pos)}
                          {e.duration_seconds > 0 ? ` / ${formatDuration(e.duration_seconds)}` : ''}
                        </span>
                      </div>
                    </div>
                  </Link>
                  <IconButton
                    variant="danger"
                    size="sm"
                    className="mr-2"
                    aria-label={t('activity.stopPlayback')}
                    title={t('activity.stopPlayback')}
                    onClick={() => void stopPlayback(e)}
                  >
                    <FiSquare />
                  </IconButton>
                </div>
              )
            })}
          </div>
        </Block>
      )}

      <Block title={t('common.server')} aside={stats && t('activity.upSince', { uptime: formatUptime(stats.uptime_seconds) })}>
        {facts.length > 0 ? (
          <div className="grid grid-cols-2 gap-x-8 gap-y-6 sm:grid-cols-4">
            {facts.map((fact) => <ServerFact key={fact.label} {...fact} />)}
          </div>
        ) : (
          <div className="h-20 rounded-control bg-fill animate-pulse" />
        )}
      </Block>

      <Block title={t('activity.sentLastHour')} aside={sent > 0 && size(sent)}>
        {sent > 0 || bandwidth.length === 0 ? <BandwidthChart points={bandwidth} /> : <p className="body-secondary">{t('activity.sentNothing')}</p>}
      </Block>

      <Block title={t('nav.libraries')} aside={libraries.length > 0 && size(libraries.reduce((sum, library) => sum + library.size_bytes, 0))}>
        {statisticsError ? (
          <RetryAlert retryLabel={t('common.retry')} onRetry={() => void loadStatistics()}>{statisticsError}</RetryAlert>
        ) : (
          <ul className="-mt-1 divide-y divide-line-subtle">
            {libraries.map((library) => (
              <li
                key={library.id}
                className="grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-4 py-2.5 text-sm sm:grid-cols-[14rem_minmax(0,1fr)_auto]"
              >
                <span className="truncate font-medium">{library.name}</span>
                <span className="caption order-3 col-span-2 sm:order-none sm:col-span-1">
                  {libraryContents(library.type, library.media_counts, library.episodes)
                    .map(({ noun, count }) => countText(t, noun, count, languageTag))
                    .join(', ')}
                </span>
                <span className="tabular-nums text-ink-80">{size(library.size_bytes)}</span>
              </li>
            ))}
          </ul>
        )}
      </Block>
    </div>
  )
}

const CHART_H = 176
const PAD_LEFT = 68
const PAD_BOTTOM = 24
const PAD_TOP = 10

// Drawn in real pixels, so axis text keeps its size on a phone and a finger can scrub the bars like a mouse
function BandwidthChart({ points }: { points: BandwidthPoint[] }) {
  const { t, languageTag } = useTranslation()
  const { formatTime } = useDateTimeFormat()
  const [hover, setHover] = useState<number | null>(null)
  const [width, setWidth] = useState(0)
  const frame = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const element = frame.current
    if (!element) return
    const measure = () => setWidth(element.clientWidth)
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    return () => observer.disconnect()
  }, [])

  const plotW = Math.max(0, width - PAD_LEFT)
  const plotH = CHART_H - PAD_BOTTOM - PAD_TOP
  const slot = points.length > 0 ? plotW / points.length : 0
  const barW = Math.max(1, slot - 2)
  const yMax = rateAxisTop(Math.max(0, ...points.map((p) => megabits(p.bytes))))
  const rate = (value: number) => `${new Intl.NumberFormat(languageTag, { maximumFractionDigits: 1 }).format(value)} Mbit/s`
  const timeLabel = (unix: number) => formatTime(unix * 1000)
  const hovered = hover != null ? points[hover] : null

  const pick = (event: PointerEvent<SVGSVGElement>) => {
    if (slot <= 0) return
    const x = event.clientX - event.currentTarget.getBoundingClientRect().left - PAD_LEFT
    setHover(Math.max(0, Math.min(points.length - 1, Math.floor(x / slot))))
  }
  const step = (event: KeyboardEvent<SVGSVGElement>) => {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return
    event.preventDefault()
    const delta = event.key === 'ArrowLeft' ? -1 : 1
    setHover((current) => Math.max(0, Math.min(points.length - 1, (current ?? points.length) + delta)))
  }

  const tipX = hover != null ? PAD_LEFT + (hover + 0.5) * slot : 0
  const tipShift = tipX < 90 ? '0%' : tipX > width - 90 ? '-100%' : '-50%'

  return (
    <div ref={frame} className="relative">
      {points.length === 0 || width === 0 ? (
        <div className="h-44 rounded-card bg-fill animate-pulse" />
      ) : (
        <svg
          width={width}
          height={CHART_H}
          viewBox={`0 0 ${width} ${CHART_H}`}
          className="block select-none outline-none touch-pan-y"
          role="img"
          aria-label={t('activity.sentLastHour')}
          tabIndex={0}
          onPointerMove={pick}
          onPointerDown={pick}
          onPointerLeave={(event) => event.pointerType === 'mouse' && setHover(null)}
          onKeyDown={step}
          onBlur={() => setHover(null)}
        >
          {[0.5, 1].map((share) => {
            const y = PAD_TOP + plotH - plotH * share
            return (
              <g key={share}>
                <line x1={PAD_LEFT} x2={width} y1={y} y2={y} stroke="var(--color-text)" strokeOpacity="0.08" />
                <text x={PAD_LEFT - 8} y={y + 4} textAnchor="end" fontSize="12" fill="var(--color-text)" fillOpacity="0.5">
                  {rate(yMax * share)}
                </text>
              </g>
            )
          })}
          <line x1={PAD_LEFT} x2={width} y1={PAD_TOP + plotH} y2={PAD_TOP + plotH} stroke="var(--color-text)" strokeOpacity="0.15" />
          {points.map((p, i) => {
            const h = p.bytes > 0 ? Math.max(2, (megabits(p.bytes) / yMax) * plotH) : 0
            return h > 0 ? (
              <rect
                key={p.t}
                x={PAD_LEFT + i * slot + (slot - barW) / 2}
                y={PAD_TOP + plotH - h}
                width={barW}
                height={h}
                rx={Math.min(2, barW / 2)}
                fill={hover === i ? ACTIVITY_COLORS.barHover : ACTIVITY_COLORS.bar}
              />
            ) : null
          })}
          {points.map((p, i) =>
            i % 15 === 0 ? (
              <text
                key={`label-${p.t}`}
                x={PAD_LEFT + (i + 0.5) * slot}
                y={CHART_H - 6}
                textAnchor="middle"
                fontSize="12"
                fill="var(--color-text)"
                fillOpacity="0.5"
              >
                {timeLabel(p.t)}
              </text>
            ) : null,
          )}
        </svg>
      )}

      {hovered && (
        <div
          role="status"
          className="absolute top-0 pointer-events-none px-2.5 py-1.5 rounded-control theme-dark bg-scrim-90 border border-line text-xs text-white whitespace-nowrap"
          style={{ left: tipX, transform: `translateX(${tipShift})` }}
        >
          <span className="font-semibold tabular-nums">{rate(megabits(hovered.bytes))}</span>{' '}
          <span className="text-ink-50">{timeLabel(hovered.t)}</span>
        </div>
      )}
    </div>
  )
}
