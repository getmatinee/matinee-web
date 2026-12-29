// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// The "Trailers and extras" shelf of a film or series, which plays local extras in the video player and the provider trailer in a dialog
'use client'

import { useEffect, useState, type ReactNode } from 'react'
import dynamic from 'next/dynamic'
import { FiPlay } from 'react-icons/fi'
import MediaHubRow from '@/components/media/MediaHubRow'
import TrailerDialog from '@/components/media/TrailerDialog'
import { api } from '@/lib/api'
import { NO_EXTRAS, parseTitleExtras, trailerSite, type MediaExtra, type TitleExtras } from '@/lib/extras'
import { formatDuration } from '@/lib/format'
import { useTranslation } from '@/lib/i18n'
import { useAssetSrc } from '@/lib/useAssetSrc'

const VideoPlayerModal = dynamic(() => import('@/components/player/VideoPlayerModal'), { ssr: false })

const TILE_WIDTH = 260

export default function ExtrasRail({
  mediaId,
  title,
  backdropUrl,
  posterUrl,
  updatedAt,
}: {
  mediaId: string
  title: string
  backdropUrl?: string | null
  posterUrl?: string | null
  updatedAt?: string
}) {
  const { t } = useTranslation()
  const [extras, setExtras] = useState<TitleExtras>(NO_EXTRAS)
  const [playing, setPlaying] = useState<{ extra: MediaExtra; title: string } | null>(null)
  const [trailerOpen, setTrailerOpen] = useState(false)
  // The title's own artwork stands in where an extra has no still yet and on the tile of the provider trailer
  const { src: artwork } = useAssetSrc(backdropUrl || posterUrl, updatedAt, 640)

  useEffect(() => {
    let cancelled = false
    setExtras(NO_EXTRAS)
    setTrailerOpen(false)
    api
      .get(`/media/${mediaId}/extras`)
      .then(({ data }) => !cancelled && setExtras(parseTitleExtras(data)))
      .catch(() => !cancelled && setExtras(NO_EXTRAS))
    return () => {
      cancelled = true
    }
  }, [mediaId])

  if (extras.extras.length === 0 && !extras.trailerUrl) return null

  const label = (extra: MediaExtra) => extra.title || t(`extras.type.${extra.extraType}`)
  const site = extras.trailerUrl ? trailerSite(extras.trailerUrl) : ''

  return (
    <>
      <MediaHubRow title={t('extras.heading')}>
        {extras.extras.map((extra) => (
          <ExtraTile
            key={extra.id}
            extra={extra}
            label={label(extra)}
            kind={extra.title ? t(`extras.type.${extra.extraType}`) : undefined}
            fallback={artwork}
            onPlay={() => setPlaying({ extra, title: label(extra) })}
          />
        ))}
        {extras.trailerUrl && (
          <button
            type="button"
            onClick={() => setTrailerOpen(true)}
            aria-label={t('extras.watchTrailerOn', { site })}
            className="group flex-shrink-0 text-left"
            style={{ width: TILE_WIDTH }}
          >
            <ExtraFrame picture={artwork} icon={<FiPlay className="w-8 h-8 text-white drop-shadow" />} />
            <span className="mt-2 block truncate text-sm font-semibold group-hover:text-primary-300 transition-colors">
              {t('extras.type.trailer')}
            </span>
            <span className="caption block truncate">{site}</span>
          </button>
        )}
      </MediaHubRow>
      <TrailerDialog url={trailerOpen ? extras.trailerUrl : null} title={title} inAppOnly={extras.trailerInAppOnly} onClose={() => setTrailerOpen(false)} />
      <VideoPlayerModal
        open={playing !== null}
        onClose={() => setPlaying(null)}
        title={playing?.title ?? ''}
        mediaFileId={playing?.extra.id}
      />
    </>
  )
}

function ExtraTile({
  extra,
  label,
  kind,
  fallback,
  onPlay,
}: {
  extra: MediaExtra
  label: string
  kind?: string
  fallback?: string
  onPlay: () => void
}) {
  const { t } = useTranslation()
  const { src: still, onError } = useAssetSrc(extra.stillUrl, undefined, 640)
  return (
    <button
      type="button"
      onClick={onPlay}
      aria-label={t('player.playTitle', { title: label })}
      className="group flex-shrink-0 text-left"
      style={{ width: TILE_WIDTH }}
    >
      <ExtraFrame
        picture={still ?? fallback}
        onError={still ? onError : undefined}
        icon={<FiPlay className="w-8 h-8 text-white drop-shadow" />}
        badge={extra.durationSeconds ? formatDuration(extra.durationSeconds) : undefined}
      />
      <span className="mt-2 block truncate text-sm font-semibold group-hover:text-primary-300 transition-colors">{label}</span>
      {kind && <span className="caption block truncate">{kind}</span>}
    </button>
  )
}

// The still or the title's own artwork under a scrim, never a picture from a third-party site, which would be a request the page makes on its own
function ExtraFrame({ picture, onError, icon, badge }: { picture?: string; onError?: () => void; icon: ReactNode; badge?: string }) {
  return (
    <span className="relative flex aspect-video w-full items-center justify-center overflow-hidden rounded-card bg-fill-3">
      {picture && (
        // eslint-disable-next-line @next/next/no-img-element -- the asset URL carries its own token and size
        <img src={picture} alt="" draggable={false} onError={onError} className="absolute inset-0 h-full w-full object-cover transition-transform group-hover:scale-105" />
      )}
      <span className="absolute inset-0 bg-scrim-40 transition-colors group-hover:bg-scrim-60" />
      <span className="relative flex items-center justify-center">{icon}</span>
      {badge && (
        <span className="absolute bottom-2 right-2 rounded-control bg-scrim-80 px-1.5 py-0.5 text-xs tabular-nums text-white">{badge}</span>
      )}
    </span>
  )
}
