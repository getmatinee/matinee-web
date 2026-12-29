// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Resolves the logo source, a custom uploaded logo first and otherwise the default mark or wordmark for the active theme

'use client'

import { useBrand } from '@/contexts/BrandContext'
import { useTheme, type Theme } from '@/contexts/ThemeContext'

type LogoShape = 'mark' | 'wordmark'

const DEFAULT_LOGO: Record<LogoShape, Record<Theme, string>> = {
  mark: {
    dark: '/assets/img/logo.png',
    light: '/assets/img/logo-light-mark.png',
    classic: '/assets/img/logo-classic.png',
  },
  wordmark: {
    dark: '/assets/img/wordmark.png',
    light: '/assets/img/wordmark-light.png',
    classic: '/assets/img/wordmark-classic.png',
  },
}

// surfaceTheme pins the default logo to a fixed palette like the always-dark auth pages
export function useLogoSrc(shape: LogoShape, surfaceTheme?: Theme): string {
  const { logoUrl } = useBrand()
  const { theme } = useTheme()
  return logoUrl || DEFAULT_LOGO[shape][surfaceTheme ?? theme]
}
