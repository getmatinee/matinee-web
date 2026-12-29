// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// React hook for the account's preferred audio language

'use client'

import { useEffect, useState } from 'react'
import { api } from '@/lib/api'

interface PlaybackPreferences {
  preferredAudio: string | null
}

// For the download dialog. The server answers which track a title opens on, since it knows the library override
export function usePlaybackPreferences(): PlaybackPreferences {
  const [prefs, setPrefs] = useState<PlaybackPreferences>({ preferredAudio: null })

  useEffect(() => {
    let cancelled = false
    api
      .get('/me/account')
      .then(({ data }) => {
        if (cancelled) return
        setPrefs({ preferredAudio: data.preferred_audio_language || null })
      })
      .catch(() => {
      })
    return () => {
      cancelled = true
    }
  }, [])

  return prefs
}
