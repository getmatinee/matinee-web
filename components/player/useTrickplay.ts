// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Seek-preview thumbnails for the video player
'use client'

import { useCallback, useRef, useState } from 'react'
import { api, getApiBaseUrl } from '@/lib/api'
import { trickplayPreview, type TrickplayManifest } from '@/lib/trickplay'
import { pollTrickplay } from '@/lib/trickplayPoll'

interface TrickplayPoll {
  token: string
  stop: () => void
}

export function useTrickplay() {
  const pollsRef = useRef(new Map<string, TrickplayPoll>())
  const tokensRef = useRef(new Map<string, string>())
  const manifestsRef = useRef<Record<string, TrickplayManifest>>({})
  const [manifests, setManifests] = useState<Record<string, TrickplayManifest>>({})
  const [seekPreview, setSeekPreview] = useState<{ time: number; x: number } | null>(null)

  // Tokens stay, since this runs on every part switch and the other parts of a film keep their previews
  const stopTrickplayPolling = useCallback(() => {
    for (const poll of pollsRef.current.values()) poll.stop()
    pollsRef.current.clear()
  }, [])

  // Only a stream token opens the manifest, and a newer one replaces a poll running on an older token or one that gave up
  const loadTrickplay = useCallback((fileId: string, token: string | null) => {
    if (!token) return
    const previousToken = tokensRef.current.get(fileId)
    tokensRef.current.set(fileId, token)
    if ((manifestsRef.current[fileId] && previousToken === token) || pollsRef.current.get(fileId)?.token === token) return
    pollsRef.current.get(fileId)?.stop()
    const poll: TrickplayPoll = { token, stop: () => {} }
    const forget = () => {
      if (pollsRef.current.get(fileId) === poll) pollsRef.current.delete(fileId)
    }
    pollsRef.current.set(fileId, poll)
    poll.stop = pollTrickplay(
      async (signal) => {
        const { data } = await api.get(`/trickplay/${fileId}/manifest`, {
          params: { token },
          signal,
          noCache: true,
          // The refusal of a stream token says nothing about the signed-in session
          skipAuthRedirect: true,
        })
        return data
      },
      (manifest) => {
        manifestsRef.current = { ...manifestsRef.current, [fileId]: manifest }
        setManifests(manifestsRef.current)
        forget()
      },
      forget,
    )
  }, [])

  // Broken sheets mean the server rebuilt the set, so the manifest is asked for once more and never twice for the same sheet
  const retriedRef = useRef(new Set<string>())
  const refreshTrickplay = useCallback((fileId: string | undefined, brokenSrc: string) => {
    const token = fileId && tokensRef.current.get(fileId)
    if (!fileId || !token || retriedRef.current.has(brokenSrc)) return
    retriedRef.current.add(brokenSrc)
    const rest = { ...manifestsRef.current }
    delete rest[fileId]
    manifestsRef.current = rest
    setManifests(rest)
    tokensRef.current.delete(fileId)
    loadTrickplay(fileId, token)
  }, [loadTrickplay])

  const hasTrickplay = useCallback(
    (fileId: string | undefined) => Boolean(fileId && manifests[fileId]),
    [manifests],
  )

  const trickplayPreviewFor = useCallback(
    (fileId: string | undefined, localTime: number) => {
      if (!fileId) return null
      const manifest = manifests[fileId]
      const token = tokensRef.current.get(fileId)
      if (!manifest || !token) return null
      return trickplayPreview(manifest, fileId, localTime, token, getApiBaseUrl())
    },
    [manifests],
  )

  return { seekPreview, setSeekPreview, loadTrickplay, refreshTrickplay, hasTrickplay, trickplayPreviewFor, stopTrickplayPolling }
}
