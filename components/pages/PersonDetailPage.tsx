// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Actor page with portrait, biography and provider facts, plus every local movie or series they appear in
'use client'

import { useEffect, useState } from 'react'
import MediaGrid from '@/components/MediaGrid'
import { api } from '@/lib/api'
import { useAssetSrc } from '@/lib/useAssetSrc'
import { useDateTimeFormat, useTranslation } from '@/lib/i18n'
import { ageOn } from '@/lib/personAge'
import MediaDetailHero from '@/components/media/MediaDetailHero'
import { DetailFacts } from '@/components/media/DetailFacts'
import { SectionHeading } from '@/components/ui/Typography'
import { RetryAlert } from '@/components/ui/Alert'
import { EmptyState } from '@/components/ui/EmptyState'
import { Spinner } from '@/components/ui/Spinner'
import { apiErrorStatus } from '@/lib/apiError'
import { countText } from '@/lib/countText'

interface Person {
  id: string
  name: string
  profile_url?: string
  biography?: string
  birthday?: string
  deathday?: string
  place_of_birth?: string
  imdb_id?: string
  homepage?: string
}

interface PersonDetailPageProps {
  personId: string
}

const linkClass = 'underline decoration-line-strong underline-offset-4 hover:text-primary-300'

export default function PersonDetailPage({ personId }: PersonDetailPageProps) {
  const { t } = useTranslation()
  const { formatDate } = useDateTimeFormat()
  const [person, setPerson] = useState<Person | null>(null)
  const [media, setMedia] = useState<any[]>([])
  const [loading, setLoading] = useState(true)
  const [failed, setFailed] = useState(false)
  const [reloadKey, setReloadKey] = useState(0)
  const { src: portrait } = useAssetSrc(person?.profile_url, undefined, 480)

  useEffect(() => {
    if (!personId) return
    let cancelled = false
    setLoading(true)
    setFailed(false)
    api
      .get(`/people/${personId}`)
      .then(({ data }) => {
        if (cancelled) return
        setPerson(data.person || null)
        setMedia(data.media || [])
      })
      .catch((err) => {
        if (cancelled) return
        setPerson(null)
        setMedia([])
        setFailed(apiErrorStatus(err) !== 404)
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [personId, reloadKey])

  if (loading) return <EmptyState icon={<Spinner size="md" />}>{t('common.loading')}</EmptyState>
  if (failed) {
    return (
      <RetryAlert retryLabel={t('common.retry')} onRetry={() => setReloadKey((key) => key + 1)}>
        {t('personDetail.loadFailed')}
      </RetryAlert>
    )
  }
  if (!person) return <EmptyState>{t('personDetail.notFound')}</EmptyState>

  const age = person.birthday ? ageOn(person.birthday, person.deathday) : null

  return (
    <div className="space-y-12 pb-24">
      <MediaDetailHero
        title={person.name}
        overview={person.biography}
        posterUrl={portrait}
        artPlaceholder={false}
        meta={
          <DetailFacts>
            {person.birthday && <span>{t('personDetail.born', { date: formatDate(person.birthday) })}</span>}
            {person.deathday && <span>{t('personDetail.died', { date: formatDate(person.deathday) })}</span>}
            {age !== null && <span>{t('personDetail.age', { age: String(age) })}</span>}
            {person.place_of_birth && <span>{person.place_of_birth}</span>}
            {person.imdb_id && (
              <a href={`https://www.imdb.com/name/${person.imdb_id}`} target="_blank" rel="noreferrer" className={linkClass}>
                IMDb
              </a>
            )}
            {person.homepage && (
              <a href={person.homepage} target="_blank" rel="noreferrer" className={linkClass}>
                {t('common.website')}
              </a>
            )}
          </DetailFacts>
        }
      />

      <section className="space-y-4">
        <SectionHeading>{countText(t, 'titles', media.length)}</SectionHeading>
        <MediaGrid media={media} />
      </section>
    </div>
  )
}
