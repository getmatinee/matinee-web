// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Recent sign-in attempts of one account from the endpoint the caller names, for the owner's and the admin's view

'use client'

import { useEffect, useState } from 'react'
import { api } from '@/lib/api'
import { useDateTimeFormat, useTranslation } from '@/lib/i18n'
import { Button } from '@/components/ui/Button'

interface SignInEvent {
  succeeded: boolean
  ip: string
  device: string
  created_at: string
}

const SIGN_IN_PAGE = 5

interface SignInHistoryProps {
  endpoint: string
}

export default function SignInHistory({ endpoint }: SignInHistoryProps) {
  const { t } = useTranslation()
  const { formatDateTime } = useDateTimeFormat()
  const [events, setEvents] = useState<SignInEvent[] | null>(null)
  const [visibleCount, setVisibleCount] = useState(SIGN_IN_PAGE)

  useEffect(() => {
    let cancelled = false
    setVisibleCount(SIGN_IN_PAGE)
    api
      .get(endpoint)
      .then(({ data }) => {
        if (!cancelled) setEvents(Array.isArray(data?.events) ? data.events : [])
      })
      .catch(() => {
        if (!cancelled) setEvents([])
      })
    return () => {
      cancelled = true
    }
  }, [endpoint])

  if (events === null) return <p className="body-secondary">{t('common.loading')}</p>
  if (events.length === 0) return <p className="body-secondary">{t('signIns.empty')}</p>

  return (
    <div>
      <ul className="divide-y divide-line-subtle">
        {events.slice(0, visibleCount).map((event, index) => (
          <li key={`${event.created_at}-${index}`} className="flex items-baseline gap-3 py-2.5 text-sm">
            <span className="min-w-0 flex-1 sm:truncate">
              {event.device || t('common.unknownDevice')}
              <span className="caption ml-2">{event.ip}</span>
              {!event.succeeded && <span className="ml-3 text-danger-300">{t('signIns.failure')}</span>}
            </span>
            <span className="caption shrink-0 tabular-nums">{formatDateTime(event.created_at)}</span>
          </li>
        ))}
      </ul>
      {events.length > visibleCount && (
        <Button variant="ghost" size="sm" className="mt-1" onClick={() => setVisibleCount((count) => count + SIGN_IN_PAGE)}>{t('common.showMore')}</Button>
      )}
    </div>
  )
}
