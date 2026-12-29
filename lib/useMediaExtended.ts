// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Stored cast and extended details of a movie or series, read once per title for its tagline, credits and cast rail

'use client'

import { useEffect, useState } from 'react'
import { api } from '@/lib/api'
import type { ExtendedDetails } from '@/lib/credits'

export interface CastMember {
  person_id: string
  name: string
  character?: string
  profile_url?: string
}

export function useMediaExtended(mediaId: string | null | undefined, enabled = true) {
  const [details, setDetails] = useState<ExtendedDetails | null>(null)
  const [cast, setCast] = useState<CastMember[]>([])

  useEffect(() => {
    setDetails(null)
    setCast([])
    if (!mediaId || !enabled) return
    let cancelled = false
    api
      .get(`/media/${mediaId}/cast`)
      .then(({ data }) => !cancelled && setCast(data?.cast || []))
      .catch(() => !cancelled && setCast([]))
    api
      .get(`/media/${mediaId}/extended`)
      .then(({ data }) => !cancelled && setDetails(data?.available ? data.details : null))
      .catch(() => !cancelled && setDetails(null))
    return () => {
      cancelled = true
    }
  }, [mediaId, enabled])

  return { details, cast }
}
