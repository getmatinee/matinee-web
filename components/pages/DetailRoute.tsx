// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Shell of every static detail route, reading the id from the query since the export has no dynamic segments
'use client'

import { Fragment, Suspense, type ReactNode } from 'react'
import { useSearchParams } from 'next/navigation'
import { EmptyState } from '@/components/ui/EmptyState'
import { useTranslation } from '@/lib/i18n'

interface DetailRouteProps {
  notFoundKey: string
  param?: string
  render: (id: string, params: URLSearchParams) => ReactNode
}

// Keyed on the value, so moving from one entity to the next mounts a fresh page instead of carrying the last one's state
function DetailInner({ notFoundKey, param = 'id', render }: DetailRouteProps) {
  const { t } = useTranslation()
  const params = useSearchParams()
  const id = params.get(param)
  if (!id) return <EmptyState>{t(notFoundKey)}</EmptyState>
  return <Fragment key={id}>{render(id, new URLSearchParams(params.toString()))}</Fragment>
}

export default function DetailRoute(props: DetailRouteProps) {
  return (
    <Suspense>
      <DetailInner {...props} />
    </Suspense>
  )
}
