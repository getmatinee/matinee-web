// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// One music artist with portrait, biography and TheAudioDB facts over an album backdrop, and the albums as a square grid
'use client'

import { useEffect, useState } from 'react'
import { api } from '@/lib/api'
import { useAssetSrc } from '@/lib/useAssetSrc'
import { useTranslation } from '@/lib/i18n'
import MediaGrid from '@/components/MediaGrid'
import MediaDetailHero from '@/components/media/MediaDetailHero'
import { DetailFacts } from '@/components/media/DetailFacts'
import { RetryAlert } from '@/components/ui/Alert'
import { EmptyState } from '@/components/ui/EmptyState'
import { Spinner } from '@/components/ui/Spinner'
import { countText } from '@/lib/countText'

interface Artist {
  name: string
  biography?: string
  country?: string
  formed_year?: number
  born_year?: number
  died_year?: number
  genre?: string
  website?: string
  thumb_url?: string
}

interface ArtistDetailPageProps {
  name: string
  libraryId?: string
}

export default function ArtistDetailPage({ name, libraryId }: ArtistDetailPageProps) {
  const { t } = useTranslation()
  const [albums, setAlbums] = useState<any[]>([])
  const [artist, setArtist] = useState<Artist | null>(null)
  const [loading, setLoading] = useState(true)
  const [failed, setFailed] = useState(false)
  const [reloadKey, setReloadKey] = useState(0)

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    setFailed(false)
    setArtist(null)
    const params: Record<string, string> = { album_artist: name, sort: 'release_date', order: 'desc' }
    if (libraryId) params.library_id = libraryId
    api
      .get('/music', { params })
      .then(({ data }) => {
        if (!cancelled) setAlbums(data?.media || [])
      })
      .catch(() => {
        if (cancelled) return
        setAlbums([])
        setFailed(true)
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    const artistParams: Record<string, string> = { name }
    if (libraryId) artistParams.library_id = libraryId
    api
      .get('/music/artist', { params: artistParams, noCache: true })
      .then(({ data }) => {
        if (!cancelled) setArtist(data?.artist || null)
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [name, libraryId, reloadKey])

  const cover = albums.find((a) => a.poster_url)
  const fanart = albums.find((a) => a.backdrop_url)
  const { src: thumb } = useAssetSrc(artist?.thumb_url, undefined, 480)
  const { src: albumCover } = useAssetSrc(cover?.poster_url, cover?.updated_at, 480)
  const { src: backdrop } = useAssetSrc(fanart?.backdrop_url, fanart?.updated_at, 1920)
  const year = artist?.formed_year
    ? t('artists.formed', { year: String(artist.formed_year) })
    : artist?.born_year
      ? t('artists.born', { year: String(artist.born_year) })
      : null

  // The server answers an unknown name with the name alone
  const unknown = artist !== null && Object.entries(artist).every(([field, value]) => field === 'name' || !value)
  if (unknown && !loading && !failed && albums.length === 0) return <EmptyState>{t('artist.notFound')}</EmptyState>

  return (
    <div className="space-y-12 pb-24">
      <MediaDetailHero
        compact
        title={artist?.name || name}
        overview={artist?.biography}
        posterUrl={thumb || albumCover}
        artShape="square"
        artInBand
        artPlaceholder={false}
        backdropUrl={backdrop}
        meta={
          <DetailFacts>
            <span>{countText(t, 'albums', albums.length)}</span>
            {artist?.country && <span>{artist.country}</span>}
            {year && <span>{year}</span>}
            {artist?.died_year ? <span>{t('artists.died', { year: String(artist.died_year) })}</span> : null}
            {artist?.genre && <span>{artist.genre}</span>}
            {artist?.website && (
              <a
                href={artist.website}
                target="_blank"
                rel="noreferrer"
                className="underline decoration-line-strong underline-offset-4 hover:text-primary-300"
              >
                {t('common.website')}
              </a>
            )}
          </DetailFacts>
        }
      />

      <section>
        {loading ? (
          <EmptyState icon={<Spinner size="md" />}>{t('common.loading')}</EmptyState>
        ) : failed ? (
          <RetryAlert retryLabel={t('common.retry')} onRetry={() => setReloadKey((key) => key + 1)}>
            {t('artist.loadFailed')}
          </RetryAlert>
        ) : albums.length === 0 ? (
          <p className="body-secondary">{t('artist.noAlbums')}</p>
        ) : (
          <MediaGrid media={albums} aspectRatio="square" />
        )}
      </section>
    </div>
  )
}
