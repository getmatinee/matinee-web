// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// React hooks around the jobs of a library, its active job, the scan button and the moment a job ends

'use client'

import { useCallback, useEffect, useMemo, useRef } from 'react'
import { useAuth } from '@/contexts/AuthContext'
import { invalidateApiCache } from '@/lib/api'
import { canManageContent } from '@/lib/contentAccess'
import { useJobsFeed, type LibraryJob } from '@/lib/jobsFeed'
import { activeJobsByLibrary, endedJobs } from '@/lib/jobFilters'
import { requestLibraryScan } from '@/lib/libraryScan'
import { useOffline } from '@/lib/offline/OfflineProvider'
import { useToast } from '@/lib/useToast'

export function useLibraryJobs(enabled = true): Record<string, LibraryJob> {
  const { jobs } = useJobsFeed(enabled)
  return useMemo(() => activeJobsByLibrary(jobs), [jobs])
}

export function useScanRequest(): (libraryId: string) => Promise<void> {
  const toast = useToast()
  return useCallback(async (libraryId) => {
    try {
      if (await requestLibraryScan(libraryId)) toast.info('toast.scanAlreadyQueued')
      else toast.success('toast.scanQueued')
    } catch {
      toast.error('toast.scanFailed')
    }
  }, [toast])
}

// Only an administrator gets the feed, so everybody else learns of new files by the timed reload
export function useLibraryJobEnd(libraryId: string | undefined, onEnd: () => void): void {
  const { user, account } = useAuth()
  const { isOffline } = useOffline()
  const { jobs } = useJobsFeed(Boolean(libraryId) && canManageContent(user, account) && !isOffline)
  const seenRef = useRef<LibraryJob[]>(jobs)
  const onEndRef = useRef(onEnd)
  useEffect(() => {
    onEndRef.current = onEnd
  }, [onEnd])
  useEffect(() => {
    const ended = endedJobs(seenRef.current, jobs)
    seenRef.current = jobs
    if (!ended.some((job) => job.library_id === libraryId)) return
    invalidateApiCache('')
    onEndRef.current()
  }, [jobs, libraryId])
}
