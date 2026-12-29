// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Top bar with search, the insights and activity panels, and the user menu

'use client'

import { Suspense, useEffect, useState } from 'react'
import { FiArrowLeft, FiMenu } from 'react-icons/fi'
import { useAuth } from '@/contexts/AuthContext'
import { useConfirm } from '@/contexts/ConfirmContext'
import { canManageContent } from '@/lib/contentAccess'
import { useOffline } from '@/lib/offline/OfflineProvider'
import { Capacitor } from '@capacitor/core'
import { isNativeApp } from '@/lib/runtimeConfig'
import { dispatchBack } from '@/lib/native/backButton'
import { isBackRootPath } from '@/lib/authRedirect'
import { useTranslation } from '@/lib/i18n'
import { useToast } from '@/lib/useToast'
import ScanNotifications from '@/components/notifications/ScanNotifications'
import ServerInsightsPanel from '@/components/notifications/ServerInsightsPanel'
import UserSettingsModal from '@/components/settings/UserSettingsModal'
import KidsPinModal from '@/components/settings/KidsPinModal'
import LibraryActivityModal from '@/components/settings/LibraryActivityModal'
import SearchField from '@/components/layout/SearchField'
import { Avatar } from '@/components/ui/Avatar'
import { IconButton } from '@/components/ui/Button'
import { MenuItem } from '@/components/ui/MenuItem'
import { Popover, PopoverTrigger } from '@/components/ui/Popover'
import { cn } from '@/lib/cn'
import { activateKidsMode, applyKidsModeChange } from '@/lib/kidsMode'
import { usePathname, useRouter } from 'next/navigation'

type TopPanel = 'insights' | 'activity' | null

export default function TopBar({ onToggleNav }: { onToggleNav?: () => void }) {
  const { user, logout, account, avatarUrl, refreshAccount } = useAuth()
  const { isOffline } = useOffline()
  const { t } = useTranslation()
  const confirm = useConfirm()
  const toast = useToast()
  const router = useRouter()
  const [menuOpen, setMenuOpen] = useState(false)
  const [userSettingsOpen, setUserSettingsOpen] = useState(false)
  const [pinModalOpen, setPinModalOpen] = useState(false)

  const kidsModeChanged = () =>
    applyKidsModeChange({ refreshAccount, push: (path) => router.push(path) })

  const activateKids = async () => {
    setMenuOpen(false)
    try {
      await activateKidsMode()
      await kidsModeChanged()
    } catch {
      toast.error('toast.kidsModeFailed')
    }
  }
  // Downloads belong to the signed-in account, so signing out offline hides them until the server is reachable again
  const signOut = async () => {
    setMenuOpen(false)
    if (isOffline && !(await confirm({ title: t('common.signOut'), message: t('topbar.signOutOfflineConfirm'), confirmLabel: t('common.signOut') }))) return
    logout()
  }
  const [topPanel, setTopPanel] = useState<TopPanel>(null)
  const [activityModalOpen, setActivityModalOpen] = useState(false)
  const [searchActive, setSearchActive] = useState(false)
  // Deferred to an effect. isNativeApp explains why
  const [native, setNative] = useState(false)
  const [iosNative, setIosNative] = useState(false)
  useEffect(() => {
    setNative(isNativeApp())
    setIosNative(isNativeApp() && Capacitor.getPlatform() === 'ios')
  }, [])
  // iOS has no hardware back button, so off the root screens the top bar offers one that runs the Android back handler
  const pathname = usePathname()
  const showIosBack = iosNative && !isBackRootPath(pathname)

  return (
    <>
      <header
        className="relative z-40 pt-safe h-app-header shrink-0 border-b border-line-subtle px-3 sm:px-4 md:px-6 flex items-center justify-between bg-gradient-to-r from-background-scrim-80 to-background-scrim-40 backdrop-blur-xl gap-3 min-w-0"
      >
        {showIosBack && (
          <IconButton
            variant="secondary"
            size="xl"
            className="text-ink-80 shrink-0"
            onClick={dispatchBack}
            aria-label={t('common.back')}
          >
            <FiArrowLeft />
          </IconButton>
        )}
        <IconButton
          variant="secondary"
          size="xl"
          className="lg:hidden text-ink-80 shrink-0"
          onClick={onToggleNav}
          aria-label={t('nav.openMenu')}
        >
          <FiMenu />
        </IconButton>
        {isOffline ? (
          <div className="flex-1 min-w-0" />
        ) : (
          <Suspense fallback={<div className="flex-1 max-w-2xl min-w-0 h-10 rounded-control bg-fill" />}>
            <SearchField onActiveChange={setSearchActive} />
          </Suspense>
        )}

        <div className={`${searchActive ? 'hidden sm:flex' : 'flex'} h-full items-center gap-1 sm:gap-2 shrink-0`}>
          {!isOffline && canManageContent(user, account) && (
            <ServerInsightsPanel
              open={topPanel === 'insights'}
              onOpenChange={(open) => setTopPanel(open ? 'insights' : null)}
            />
          )}
          {/* Native users always get the panel, which carries their offline-download activity even while offline */}
          {((!isOffline && canManageContent(user, account)) || native) && (
            <ScanNotifications
              open={topPanel === 'activity'}
              onOpenChange={(open) => setTopPanel(open ? 'activity' : null)}
              onOpenFullView={() => setActivityModalOpen(true)}
            />
          )}
          <Popover
            open={menuOpen}
            onOpenChange={setMenuOpen}
            width="menu"
            trigger={
              <PopoverTrigger open={menuOpen} onClick={() => setMenuOpen((prev) => !prev)} className="md:px-1.5" aria-label={t('topbar.user')}>
                <Avatar url={avatarUrl} name={user?.username ?? ''} letters={2} size="sm" tone="solid" className="w-10 h-10 md:w-8 md:h-8 text-white" />
                <span className={cn('hidden font-semibold md:block', !menuOpen && 'text-white')}>{user?.username}</span>
              </PopoverTrigger>
            }
          >
            <div className="py-1">
              {!account.kidsModeActive && !isOffline && (
                <MenuItem
                  onClick={() => {
                    setMenuOpen(false)
                    setUserSettingsOpen(true)
                  }}
                >
                  {t('topbar.settings')}
                </MenuItem>
              )}
              {account.kidsProfileEnabled && !account.kidsModeActive && !isOffline && (
                <MenuItem tone="primary" onClick={activateKids}>
                  {t('kids.activateMode')}
                </MenuItem>
              )}
              {account.kidsModeActive && !isOffline && (
                <MenuItem
                  tone="primary"
                  onClick={() => {
                    setMenuOpen(false)
                    setPinModalOpen(true)
                  }}
                >
                  {t('kids.exitMode')}
                </MenuItem>
              )}
              <MenuItem onClick={signOut}>
                {t('common.signOut')}
              </MenuItem>
            </div>
          </Popover>
        </div>
      </header>
      <UserSettingsModal open={userSettingsOpen && !isOffline} onClose={() => setUserSettingsOpen(false)} />
      <KidsPinModal
        open={pinModalOpen}
        onClose={() => setPinModalOpen(false)}
        onUnlocked={kidsModeChanged}
      />
      <LibraryActivityModal open={activityModalOpen} onClose={() => setActivityModalOpen(false)} />
    </>
  )
}
