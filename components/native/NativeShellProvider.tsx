// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Android back button behavior and the one-time notification prompt of the native shell
'use client'

import { useEffect, useRef, useState } from 'react'
import { usePathname, useRouter } from 'next/navigation'
import { useAuth } from '@/contexts/AuthContext'
import { useTranslation } from '@/lib/i18n'
import { isNativeApp } from '@/lib/runtimeConfig'
import { consumeBack } from '@/lib/native/backHandler'
import {
  exitApp,
  initBackButton,
  isBackButtonRegistered,
  setBackButtonHandler,
  type BackEvent,
} from '@/lib/native/backButton'
import { initDeepLinks, setDeepLinkHandler } from '@/lib/native/deepLink'
import { syncNativeStrings } from '@/lib/native/backgroundDownloader'
import { Button } from '@/components/ui/Button'
import { Dialog } from '@/components/ui/Dialog'
import { holdLightSystemBarIcons, showSystemBars, watchSafeArea } from '@/lib/native/systemBars'
import { lockPortrait } from '@/lib/native/orientation'
import { logNative } from '@/lib/native/debugLog'
import { isAuthPath, isBackRootPath } from '@/lib/authRedirect'

export default function NativeShellProvider() {
  const router = useRouter()
  const pathname = usePathname()
  const { token } = useAuth()
  const { t, locale } = useTranslation()
  const [native, setNative] = useState(false)
  const [exitVisible, setExitVisible] = useState(false)
  const pathnameRef = useRef(pathname)
  pathnameRef.current = pathname
  const routerRef = useRef(router)
  routerRef.current = router

  useEffect(() => setNative(isNativeApp()), [])

  useEffect(() => {
    void lockPortrait()
  }, [])

  useEffect(() => watchSafeArea(), [])

  useEffect(() => (isAuthPath(pathname) ? holdLightSystemBarIcons() : undefined), [pathname])

  useEffect(() => {
    initBackButton()
    const handleBack = ({ canGoBack }: BackEvent) => {
      logNative(
        `backButton path=${pathnameRef.current} fullscreen=${Boolean(document.fullscreenElement)} canGoBack=${canGoBack}`,
      )
      if (consumeBack()) return
      // Safety net apart from the player's own handler, so the user is never trapped in HTML fullscreen
      if (document.fullscreenElement) {
        void document.exitFullscreen().catch(() => {})
        void showSystemBars()
        return
      }
      if (isBackRootPath(pathnameRef.current)) {
        setExitVisible(true)
        return
      }
      if (canGoBack) {
        const before = pathnameRef.current
        routerRef.current.back()
        setTimeout(() => {
          if (pathnameRef.current === before) routerRef.current.replace('/')
        }, 300)
      } else {
        routerRef.current.replace('/')
      }
    }
    setBackButtonHandler(handleBack)
    initDeepLinks()
    setDeepLinkHandler((path) => routerRef.current.push(path))
  }, [])

  useEffect(() => {
    if (!isBackRootPath(pathname)) setExitVisible(false)
  }, [pathname])

  useEffect(() => {
    void syncNativeStrings()
  }, [locale])

  useEffect(() => {
    if (native && token) {
      logNative(`backButton registered=${isBackButtonRegistered()}`)
    }
  }, [native, token])

  if (!native) return null

  // Second back press while the question is up quits instead of dismissing it
  return (
    <Dialog
      open={exitVisible}
      onClose={() => setExitVisible(false)}
      onBack={() => exitApp()}
      title={t('exit.title')}
      size="sm"
      compact
      closeLabel={t('common.cancel')}
      footer={
        <>
          <Button variant="ghost" onClick={() => setExitVisible(false)}>
            {t('common.cancel')}
          </Button>
        </>
      }
    >
      <p className="body-secondary">{t('exit.hint')}</p>
    </Dialog>
  )
}
