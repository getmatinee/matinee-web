// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Background and card shared by the sign-in, registration, password reset and connect pages
'use client'

import type { ReactNode } from 'react'
import Image from 'next/image'
import { useBrand } from '@/contexts/BrandContext'
import { useTheme } from '@/contexts/ThemeContext'
import { useLogoSrc } from '@/lib/useLogoSrc'
import { useRandomBackground } from '@/lib/useRandomBackground'

export function AuthFrame({ children }: { children: ReactNode }) {
  const backgroundUrl = useRandomBackground('login')
  return (
    // 100dvh plus a scrollable page keeps the form usable when the phone keyboard opens
    <div className="theme-dark relative flex items-center justify-center min-h-screen overflow-y-auto auth-frame px-safe" style={{ minHeight: '100dvh' }}>
      {backgroundUrl ? (
        <div
          className="fixed inset-0 bg-cover bg-center bg-no-repeat scale-105"
          style={{ backgroundImage: `url(${backgroundUrl})` }}
          aria-hidden
        />
      ) : (
        <div className="fixed inset-0 bg-gradient-to-br from-surface-2 via-background to-surface" aria-hidden />
      )}
      <div className="fixed inset-0 bg-scrim-60 bg-gradient-to-b from-scrim-70 via-scrim-50 to-scrim-80" aria-hidden />
      {children}
    </div>
  )
}

export function AuthCard({ children }: { children: ReactNode }) {
  return (
    <div className="relative z-10 w-full max-w-md my-auto p-6 sm:p-8 mx-4 bg-scrim-80 backdrop-blur-md rounded-dialog border border-line shadow-2xl">
      {children}
    </div>
  )
}

export function AuthLogo() {
  const { displayName } = useBrand()
  const { theme } = useTheme()
  const logoSrc = useLogoSrc('wordmark', theme === 'classic' ? 'classic' : 'dark')
  return (
    <div className="flex justify-center mb-6">
      <Image src={logoSrc} alt={displayName} width={182} height={56} className="h-14 w-auto max-w-[240px] object-contain" unoptimized />
    </div>
  )
}

export function AuthFooter({ children }: { children: ReactNode }) {
  return <div className="mt-6 pt-6 border-t border-line text-center space-y-4">{children}</div>
}
