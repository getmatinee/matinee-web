// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

import type { Metadata, Viewport } from 'next'
import localFont from 'next/font/local'
import './globals.css'
// Imported here, since Tailwind would resolve an @import of it in globals.css against the working directory
import './themes.css'
import { AuthProvider } from '@/contexts/AuthContext'
import { BrandProvider } from '@/contexts/BrandContext'
import { ThemeProvider } from '@/contexts/ThemeContext'
import { MusicPlayerProvider } from '@/contexts/MusicPlayerContext'
import { NotificationProvider } from '@/contexts/NotificationContext'
import { ConfirmProvider } from '@/contexts/ConfirmContext'
import { LocaleProvider } from '@/lib/i18n'
import { OfflineProvider } from '@/lib/offline/OfflineProvider'
import { SITE_TITLE } from '@/lib/product'
import AppShell from '@/components/layout/AppShell'
import { BOOT_GUARD_SCRIPT } from './bootGuard'
import { NATIVE_PLATFORM_SCRIPT } from './nativePlatform'
import { STORAGE_FALLBACK_SCRIPT } from './storageFallback'
import NativeShellProvider from '@/components/native/NativeShellProvider'

const appFont = localFont({
  src: './fonts/source-sans-3-latin-wght-normal.woff2',
  weight: '200 900',
  display: 'swap',
  variable: '--font-app',
})

export const metadata: Metadata = {
  title: SITE_TITLE,
  description: 'Self-hosted media server for films, series, music and audiobooks. Streams to the browser, phone, TV and car.',
}

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: '#131110',
  ...(process.env.BUILD_TARGET === 'mobile' ? { maximumScale: 1, userScalable: false } : {}),
}

export default function RootLayout({
  children,
}: {
  children: React.ReactNode
}) {
  // The font variables sit on html because the Tailwind font tokens resolve them on the root element
  return (
    <html lang="en" className={appFont.variable} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: STORAGE_FALLBACK_SCRIPT }} />
        <script dangerouslySetInnerHTML={{ __html: NATIVE_PLATFORM_SCRIPT }} />
        <script dangerouslySetInnerHTML={{ __html: BOOT_GUARD_SCRIPT }} />
        <script
          dangerouslySetInnerHTML={{
            __html:
              "try{var t=localStorage.getItem('ui_theme');if(t==='light'||t==='classic'){document.documentElement.dataset.theme=t}}catch(e){}",
          }}
        />
      </head>
      <body className={`${appFont.className} bg-background text-white overflow-x-hidden`}>
        <AuthProvider>
          <BrandProvider>
            <ThemeProvider>
              <LocaleProvider>
                <OfflineProvider>
                  <NotificationProvider>
                    <ConfirmProvider>
                      <MusicPlayerProvider>
                        <AppShell>{children}</AppShell>
                        <NativeShellProvider />
                      </MusicPlayerProvider>
                    </ConfirmProvider>
                  </NotificationProvider>
                </OfflineProvider>
              </LocaleProvider>
            </ThemeProvider>
          </BrandProvider>
        </AuthProvider>
      </body>
    </html>
  )
}
