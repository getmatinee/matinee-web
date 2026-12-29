// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Frames every authenticated page with the sidebar, top bar and ambiance background, and runs the auth and setup guards

'use client'

import { Suspense, useEffect, useState } from 'react'
import Image from 'next/image'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { useAuth } from '@/contexts/AuthContext'
import { useBrand } from '@/contexts/BrandContext'
import { useLogoSrc } from '@/lib/useLogoSrc'
import { useTheme } from '@/contexts/ThemeContext'
import { SUPPORTED_API_LEVEL } from '@/lib/api'
import { reportPageErrors } from '@/lib/clientErrors'
import { isAppOutdated, isServerOutdated, probeServerApiLevel } from '@/lib/serverLevel'
import { useTranslation } from '@/lib/i18n'
import { Alert } from '@/components/ui/Alert'
import { getServerBaseUrl, isNativeApp } from '@/lib/runtimeConfig'
import { useBackHandler } from '@/lib/native/backHandler'
import { useDrawerSwipe } from '@/lib/useDrawerSwipe'
import { useRandomBackground } from '@/lib/useRandomBackground'
import { useMusicPlayerOptional } from '@/contexts/MusicPlayerContext'
import { cn } from '@/lib/cn'
import { authReturnPath, clearAuthReturn, isAuthPath, loginPath } from '@/lib/authRedirect'
import { Spinner } from '@/components/ui/Spinner'
import { Button } from '@/components/ui/Button'
import Navigation from './Navigation'
import TopBar from './TopBar'
import AdminAlerts from '@/components/notifications/AdminAlerts'
import ScanResults from '@/components/notifications/ScanResults'
import AdminProblemBanner from '@/components/notifications/AdminProblemBanner'
import LibraryWizard from '@/components/libraries/LibraryWizard'
import OfflineBanner from '@/components/offline/OfflineBanner'
import { updateLibraryVisit } from '@/lib/libraryVisit'

function LoadingScreen({ children }: { children?: React.ReactNode }) {
  const { displayName } = useBrand()
  const logoSrc = useLogoSrc('wordmark')
  return (
    <div className="min-h-screen bg-background flex items-center justify-center text-white">
      <div className="flex flex-col items-center gap-4 px-6 text-center">
        <div className={cn('flex flex-col items-center gap-4', !children && 'animate-pulse')}>
          <Image
            src={logoSrc}
            alt={displayName}
            width={156}
            height={48}
            className="h-12 w-auto max-w-[240px] object-contain"
            unoptimized
          />
        </div>
        {children}
      </div>
    </div>
  )
}

function ServerWaitScreen() {
  const { t } = useTranslation()
  const { serverWait, retryServer } = useAuth()
  return (
    <LoadingScreen>
      <Spinner size="lg" />
      <p className="font-semibold">{t('boot.waitingTitle')}</p>
      <p className="body-secondary max-w-md">
        {serverWait?.message ? t('boot.serverProblem', { message: serverWait.message }) : t('boot.waitingHint')}
      </p>
      <Button variant="secondary" onClick={retryServer}>
        {t('boot.retryNow')}
      </Button>
    </LoadingScreen>
  )
}

function LibraryVisitTracker() {
  const pathname = usePathname()
  const searchParams = useSearchParams()
  const libraryId = searchParams.get('id')
  useEffect(() => updateLibraryVisit(pathname, libraryId), [pathname, libraryId])
  return null
}

export default function AppShell({ children }: { children: React.ReactNode }) {
  const { user, loading, needsSetup, serverWait } = useAuth()
  const pathname = usePathname()
  const router = useRouter()
  const [mobileNavOpen, setMobileNavOpen] = useState(false)
  useBackHandler(mobileNavOpen, () => setMobileNavOpen(false))
  useDrawerSwipe({
    isOpen: mobileNavOpen,
    onOpen: () => setMobileNavOpen(true),
    onClose: () => setMobileNavOpen(false),
  })
  const [libraryWizardOpen, setLibraryWizardOpen] = useState(false)
  const { theme } = useTheme()
  const randomAmbiance = useRandomBackground('ambiance')
  const onSettings = Boolean(pathname?.startsWith('/settings'))
  const ambianceUrl = theme === 'light' || !(pathname === '/' || pathname === '/libraries/detail') ? null : randomAmbiance
  const playerOpen = Boolean(useMusicPlayerOptional()?.currentTrack)
  const { t } = useTranslation()
  const [serverLevel, setServerLevel] = useState<number | null>(null)

  useEffect(() => {
    if (isNativeApp() && !getServerBaseUrl()) return
    let cancelled = false
    void probeServerApiLevel().then((level) => {
      if (!cancelled) setServerLevel(level)
    })
    return () => {
      cancelled = true
    }
  }, [user?.id])

  const isAuthRoute = isAuthPath(pathname)
  const isSettingsRoute = pathname?.startsWith('/settings')
  const isConnectRoute = pathname?.startsWith('/connect')

  useEffect(() => {
    if (isNativeApp() && !getServerBaseUrl() && !isConnectRoute) {
      router.replace('/connect')
    }
  }, [pathname, isConnectRoute, router])

  useEffect(() => {
    if (user && !user.is_admin && isSettingsRoute) {
      router.replace('/')
    }
  }, [user, isSettingsRoute, router])

  useEffect(() => {
    window.__matineeBoot?.ok?.()
  }, [])

  useEffect(() => reportPageErrors(), [])

  useEffect(() => {
    if (loading) return
    if (isNativeApp() && !getServerBaseUrl()) return
    if ((!user || needsSetup) && !isAuthRoute) {
      router.replace(loginPath(`${window.location.pathname}${window.location.search}${window.location.hash}`))
      return
    }
    if (user && isAuthRoute && !needsSetup) {
      router.replace(authReturnPath(window.location.search))
      return
    }
    if (user && !isAuthRoute) clearAuthReturn()
  }, [user, loading, isAuthRoute, router, needsSetup])

  useEffect(() => {
    const handleOpenLibraryWizard = () => {
      setMobileNavOpen(false)
      setLibraryWizardOpen(true)
    }
    window.addEventListener('openLibraryWizard', handleOpenLibraryWizard)
    return () => window.removeEventListener('openLibraryWizard', handleOpenLibraryWizard)
  }, [])

  if (loading) {
    return serverWait ? <ServerWaitScreen /> : <LoadingScreen />
  }

  if (needsSetup) {
    if (!isAuthRoute) {
      return <LoadingScreen />
    }
    return <>{children}</>
  }

  if (!user) {
    if (isAuthRoute) {
      return <>{children}</>
    }
    return <LoadingScreen />
  }

  if (isAuthRoute) {
    return <LoadingScreen />
  }

  const handleAddLibrary = () => {
    setMobileNavOpen(false)
    setLibraryWizardOpen(true)
  }

  const ambianceBackgroundStyle = ambianceUrl
    ? {
        backgroundImage: [
          'linear-gradient(color-mix(in srgb, var(--color-scrim) 40%, transparent), color-mix(in srgb, var(--color-scrim) 40%, transparent))',
          'linear-gradient(to bottom, color-mix(in srgb, var(--color-background) 90%, transparent), color-mix(in srgb, var(--color-background) 85%, transparent), color-mix(in srgb, var(--color-background) 92%, transparent))',
          `url(${JSON.stringify(ambianceUrl)})`,
        ].join(', '),
        backgroundPosition: 'center, center, center',
        backgroundRepeat: 'no-repeat, no-repeat, no-repeat',
        backgroundSize: 'cover, cover, cover',
      }
    : undefined

  return (
    <div className="h-screen px-safe bg-background text-white flex" style={{ height: '100dvh' }}>
      <Suspense fallback={null}><LibraryVisitTracker /></Suspense>
      <Navigation onAddLibrary={handleAddLibrary} />
      <div className="flex-1 flex flex-col min-w-0">
        <TopBar onToggleNav={() => setMobileNavOpen(true)} />
        <AdminProblemBanner />
        <AdminAlerts />
        <ScanResults />
        <OfflineBanner />
        {isServerOutdated(serverLevel) && (
          <Alert tone="warning" className="mx-3 mt-3 sm:mx-4 md:mx-6">
            {t('shell.serverOutdated', { server: String(serverLevel), app: String(SUPPORTED_API_LEVEL) })}
          </Alert>
        )}
        {isAppOutdated(serverLevel) && (
          <Alert tone="warning" className="mx-3 mt-3 sm:mx-4 md:mx-6">
            {t('shell.appOutdated', { server: String(serverLevel), app: String(SUPPORTED_API_LEVEL) })}
          </Alert>
        )}
        <div className="relative flex-1 min-h-0">
          <div
            aria-hidden
            className={`absolute inset-0 ${
              ambianceUrl || onSettings ? '' : ''
            }`}
            style={ambianceBackgroundStyle}
          />
          <main className="relative h-full overflow-y-auto overflow-x-hidden p-3 sm:p-4 md:p-6 [scrollbar-gutter:stable]">
            <div
              className="min-h-full"
              style={{ paddingBottom: playerOpen ? 'var(--player-bar-height, 97px)' : 'var(--safe-area-bottom)' }}
            >
              {children}
            </div>
          </main>
        </div>
      </div>
      {mobileNavOpen && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div className="absolute inset-0 bg-scrim-70" onClick={() => setMobileNavOpen(false)} />
          <div className="absolute inset-y-0 left-safe z-10">
            <Navigation
              isMobile
              onClose={() => setMobileNavOpen(false)}
              onAddLibrary={handleAddLibrary}
            />
          </div>
        </div>
      )}
      <LibraryWizard
        open={libraryWizardOpen}
        onClose={() => setLibraryWizardOpen(false)}
        onCreated={() => {
          setLibraryWizardOpen(false)
          window.dispatchEvent(new CustomEvent('libraryChanged'))
        }}
      />
    </div>
  )
}
