// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Offline mode context of the native shell, true while the server is unreachable and always false on the web

'use client'

import { createContext, useCallback, useContext, useEffect, useMemo, useState, ReactNode } from 'react'
import { useRouter } from 'next/navigation'
import { apiUrl, ensureAssetToken, getSessionScope, setAuthRedirectSuppressed } from '@/lib/api'
import { isNativeApp, getServerBaseUrl } from '@/lib/runtimeConfig'
import { getCapApp, getNetwork } from '@/lib/native/capacitor'
import { loadCatalog } from '@/lib/offline/catalog'
import { healOfflineItems, resumeIncompleteDownloads } from '@/lib/offline/downloadManager'
import { useAuth } from '@/contexts/AuthContext'
import { startProgressSync } from '@/lib/offline/progressSync'
import { flushProgressQueue } from '@/lib/offline/progressQueue'
import { setPlaybackReporterOffline } from '@/lib/offline/playbackReporter'
import { nextProbeDelay } from '@/lib/offline/probeDelay'
import { serialCheck } from '@/lib/offline/reachabilityCheck'
import { reconnectSocketsNow } from '@/lib/ws'

interface OfflineContextValue {
  isOffline: boolean
  refresh: () => Promise<void>
}

const OfflineContext = createContext<OfflineContextValue>({ isOffline: false, refresh: async () => {} })

async function serverReachable(): Promise<boolean> {
  if (!getServerBaseUrl()) return true
  try {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), 4000)
    const res = await fetch(apiUrl('/health'), { signal: controller.signal, cache: 'no-store' })
    clearTimeout(timer)
    return res.ok
  } catch {
    return false
  }
}

export function OfflineProvider({ children }: { children: ReactNode }) {
  const [isOffline, setIsOffline] = useState(false)
  const [foreground, setForeground] = useState(true)
  const [networkEpoch, setNetworkEpoch] = useState(0)
  const { user, token } = useAuth()
  const owner = user && token ? getSessionScope() : null
  const router = useRouter()

  useEffect(() => {
    if (!isNativeApp()) return
    void loadCatalog()
      .then(() => resumeIncompleteDownloads())
      .then(() => healOfflineItems())
      .catch(() => {})
  }, [owner])

  const applyState = useCallback((offline: boolean) => {
    setIsOffline(offline)
    setAuthRedirectSuppressed(offline)
    setPlaybackReporterOffline(offline)
  }, [])

  useEffect(() => {
    if (!isNativeApp() || isOffline || !foreground || !owner) return
    return startProgressSync(flushProgressQueue, getSessionScope)
  }, [isOffline, foreground, owner])

  const check = useMemo(
    () =>
      serialCheck(async () => {
        // Network-up does not imply server-up
        const reachable = await serverReachable()
        applyState(!reachable)
        if (!reachable) return
        reconnectSocketsNow()
        void ensureAssetToken()
      }),
    [applyState],
  )

  const refresh = useCallback(async () => {
    if (isNativeApp()) await check()
  }, [check])

  // One probe after a network event can fail while the connection settles, so every network event restarts the short delays
  useEffect(() => {
    if (!isNativeApp() || !isOffline || !foreground) return
    let cancelled = false
    let attempt = 0
    let timer: ReturnType<typeof setTimeout> | undefined
    const schedule = () => {
      timer = setTimeout(async () => {
        await refresh()
        attempt += 1
        if (!cancelled) schedule()
      }, nextProbeDelay(attempt))
    }
    schedule()
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [isOffline, foreground, networkEpoch, refresh])

  useEffect(() => {
    if (!isNativeApp()) return
    void refresh()
    const recheck = () => {
      if (document.visibilityState === 'visible') void refresh()
    }
    const networkChanged = () => {
      setNetworkEpoch((n) => n + 1)
      void refresh()
    }
    window.addEventListener('online', networkChanged)
    document.addEventListener('visibilitychange', recheck)

    let removeNetwork: (() => void) | undefined
    let removeResume: (() => void) | undefined

    void (async () => {
      const Network = getNetwork()
      // Android reports connected only once it validated the network and reports the loss of a replaced network as none, so only a probe decides
      const handle = await Network.addListener('networkStatusChange', networkChanged)
      removeNetwork = () => void handle.remove()

      const App = getCapApp()
      const resume = await App.addListener('appStateChange', (state) => {
        setForeground(state.isActive)
        if (state.isActive) {
          void refresh()
          // Catches up with everything the native downloader did while the WebView was asleep
          void resumeIncompleteDownloads().catch(() => {})
        }
      })
      removeResume = () => void resume.remove()
    })()

    const openDownloads = () => router.push('/downloads')
    window.addEventListener('matinee:open-downloads', openDownloads)

    return () => {
      removeNetwork?.()
      removeResume?.()
      window.removeEventListener('online', networkChanged)
      document.removeEventListener('visibilitychange', recheck)
      window.removeEventListener('matinee:open-downloads', openDownloads)
    }
  }, [refresh, router])

  const value = useMemo(() => ({ isOffline, refresh }), [isOffline, refresh])
  return <OfflineContext.Provider value={value}>{children}</OfflineContext.Provider>
}

export function useOffline(): OfflineContextValue {
  return useContext(OfflineContext)
}
