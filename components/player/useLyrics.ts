// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Fetches and parses lyrics for the current track, keeping the last answer so reopening the view does not refetch

'use client'

import { useEffect, useRef, useState } from 'react'
import { api } from '@/lib/api'
import { parseLrc, type ParsedLyrics } from '@/lib/lrc'

export interface LyricsState {
  fileId: string
  status: 'loading' | 'none' | 'ready'
  parsed?: ParsedLyrics
}

export function useLyrics(mediaFileId: string, enabled: boolean): LyricsState | null {
  const [state, setState] = useState<LyricsState | null>(null)
  const lastRef = useRef<LyricsState | null>(null)

  useEffect(() => {
    if (!enabled) {
      setState(null)
      return
    }
    const last = lastRef.current
    if (last && last.fileId === mediaFileId && last.status !== 'loading') {
      setState(last)
      return
    }
    let cancelled = false
    setState({ fileId: mediaFileId, status: 'loading' })
    api
      .get(`/music/lyrics/${mediaFileId}`)
      .then(({ data }) => {
        if (cancelled) return
        const lyrics = typeof data?.lyrics === 'string' ? data.lyrics.trim() : ''
        const next: LyricsState = {
          fileId: mediaFileId,
          status: lyrics ? 'ready' : 'none',
          parsed: lyrics ? parseLrc(lyrics) : undefined,
        }
        lastRef.current = next
        setState(next)
      })
      .catch(() => {
        if (cancelled) return
        const next: LyricsState = { fileId: mediaFileId, status: 'none' }
        lastRef.current = next
        setState(next)
      })
    return () => {
      cancelled = true
    }
  }, [enabled, mediaFileId])

  return state
}
