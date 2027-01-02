// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Tab navigation around every settings page, behind the admin gate

'use client'

import { ReactNode, useEffect } from 'react'
import { usePathname, useRouter } from 'next/navigation'
import { useAuth } from '@/contexts/AuthContext'
import { useTranslation } from '@/lib/i18n'
import { usePageTitle } from '@/lib/usePageTitle'
import { PageTitle } from '@/components/ui/Typography'
import { Tabs } from '@/components/ui/Tabs'

const TABS = [
  { href: '/settings/general', labelKey: 'settingsTabs.general' },
  { href: '/settings/libraries', labelKey: 'serverSettings.mediaLibraries' },
  { href: '/settings/metadata', labelKey: 'settingsTabs.metadata' },
  { href: '/settings/playback', labelKey: 'common.playback' },
  { href: '/settings/users', labelKey: 'serverSettings.profilesAccess' },
  { href: '/settings/email', labelKey: 'settingsTabs.email' },
  { href: '/settings/plugins', labelKey: 'common.plugins' },
  { href: '/settings/insights', labelKey: 'settingsTabs.insights' },
] as const

export default function SettingsLayout({ children }: { children: ReactNode }) {
  const router = useRouter()
  const pathname = usePathname()
  const { user, account } = useAuth()
  const { t } = useTranslation()
  const activeTab = TABS.find((tab) => pathname === tab.href || pathname.startsWith(`${tab.href}/`))
  usePageTitle(t(activeTab?.labelKey ?? 'serverSettings.title'))

  useEffect(() => {
    if (user && (!user.is_admin || account.kidsModeActive)) {
      router.replace('/')
    }
  }, [user, account.kidsModeActive, router])

  if (!user?.is_admin || account.kidsModeActive) return null

  return (
    <div className="space-y-6">
      <header>
        <PageTitle>{t('serverSettings.title')}</PageTitle>
      </header>

      <nav aria-label={t('serverSettings.title')}>
        <Tabs
          items={TABS.map((tab) => ({ id: tab.href, href: tab.href, label: t(tab.labelKey) }))}
          active={activeTab?.href ?? ''}
        />
      </nav>

      <div className="max-w-4xl space-y-6">{children}</div>
    </div>
  )
}
