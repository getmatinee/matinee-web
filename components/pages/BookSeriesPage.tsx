// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// One audiobook series with a cover from the newest book and every book of the series in a square grid

'use client'

import { useEffect, useState } from 'react'
import { api } from '@/lib/api'
import { useTranslation } from '@/lib/i18n'
import { useAssetSrc } from '@/lib/useAssetSrc'
import MediaGrid from '@/components/MediaGrid'
import MediaDetailHero from '@/components/media/MediaDetailHero'
import { DetailFacts } from '@/components/media/DetailFacts'
import { EmptyState } from '@/components/ui/EmptyState'
import { RetryAlert } from '@/components/ui/Alert'
import { countText } from '@/lib/countText'

interface BookSeriesPageProps {
  name: string
  libraryId?: string
}

export default function BookSeriesPage({ name, libraryId }: BookSeriesPageProps) {
  const { t } = useTranslation()
  const [books, setBooks] = useState<any[]>([])
  const [pinnedCover, setPinnedCover] = useState('')
  const [loading, setLoading] = useState(true)
  const [failed, setFailed] = useState(false)
  const [reloadKey, setReloadKey] = useState(0)

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    setFailed(false)
    const params: Record<string, string> = { book_series: name, sort: 'book_number', order: 'asc', limit: '500' }
    if (libraryId) params.library_id = libraryId
    api
      .get('/audiobooks', { params })
      .then(({ data }) => {
        if (!cancelled) setBooks(data?.media || [])
      })
      .catch(() => {
        if (cancelled) return
        setBooks([])
        setFailed(true)
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    api
      .get('/audiobooks/series-meta', { params: libraryId ? { name, library_id: libraryId } : { name } })
      .then(({ data }) => {
        if (!cancelled) setPinnedCover(data?.poster_url || '')
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [name, libraryId, reloadKey])

  const cover = pinnedCover || books.find((b) => b.poster_url)?.poster_url
  const { src: coverUrl, onError: coverFailed } = useAssetSrc(cover, undefined, 480)

  if (failed) {
    return (
      <RetryAlert retryLabel={t('common.retry')} onRetry={() => setReloadKey((key) => key + 1)}>
        {t('bookSeries.loadFailed')}
      </RetryAlert>
    )
  }

  if (!loading && books.length === 0) return <EmptyState>{t('bookSeries.notFound')}</EmptyState>

  return (
    <div className="space-y-12 pb-24">
      <MediaDetailHero
        title={name}
        posterUrl={coverUrl}
        artShape="square"
        onArtError={coverFailed}
        meta={
          <DetailFacts>
            <span>{countText(t, 'books', books.length)}</span>
          </DetailFacts>
        }
      />

      {loading ? <EmptyState>{t('common.loading')}</EmptyState> : <MediaGrid media={books} aspectRatio="square" />}
    </div>
  )
}
