// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Resolves the active UI theme out of Coffee dark, Coffee light and Classic
'use client'

import { createContext, useCallback, useContext, useEffect, useMemo, useState, ReactNode } from 'react'
import { api } from '@/lib/api'
import { applySystemBarTheme } from '@/lib/native/systemBars'
import { useAuth } from '@/contexts/AuthContext'

export type Theme = 'dark' | 'light' | 'classic'

export const THEME_OPTIONS: { value: Theme; labelKey: string }[] = [
  { value: 'dark', labelKey: 'userSettings.themeCoffee' },
  { value: 'light', labelKey: 'userSettings.themeCoffeeLight' },
  { value: 'classic', labelKey: 'userSettings.themeClassic' },
]
export type ThemePreference = '' | Theme

const THEME_COLORS: Record<Theme, string> = {
  dark: '#131110',
  light: '#F5ECDD',
  classic: '#121621',
}

function normalizeTheme(value: unknown): Theme {
  return value === 'light' || value === 'classic' ? value : 'dark'
}

export function normalizePreference(value: unknown): ThemePreference {
  return value === 'light' || value === 'classic' || value === 'dark' ? value : ''
}

function applyTheme(theme: Theme) {
  const root = document.documentElement
  if (theme === 'dark') {
    delete root.dataset.theme
  } else {
    root.dataset.theme = theme
  }
  const meta = document.querySelector('meta[name="theme-color"]')
  if (meta) meta.setAttribute('content', THEME_COLORS[theme])
  void applySystemBarTheme(theme, THEME_COLORS[theme])
}

type ThemeContextValue = {
  theme: Theme
  preference: ThemePreference
  serverDefault: Theme
  setTheme: (preference: ThemePreference) => void
}

const ThemeContext = createContext<ThemeContextValue | undefined>(undefined)

export function ThemeProvider({ children }: { children: ReactNode }) {
  const { user, serverTheme } = useAuth()
  const [preference, setPreferenceState] = useState<ThemePreference>(() => {
    if (typeof window === 'undefined') return ''
    return normalizePreference(localStorage.getItem('ui_theme'))
  })
  // Follows every status refresh, so an admin's new default reaches the page without a reload
  const serverDefault = normalizeTheme(serverTheme)

  useEffect(() => {
    if (!user) return
    const stored = typeof window !== 'undefined' ? localStorage.getItem('ui_theme') : null
    api.get('/me/account')
      .then(({ data }) => {
        const pref = normalizePreference(data?.ui_theme ?? stored ?? '')
        setPreferenceState(pref)
        localStorage.setItem('ui_theme', pref)
      })
      .catch(() => {})
  }, [user])

  const theme: Theme = preference === '' ? serverDefault : preference

  useEffect(() => {
    applyTheme(theme)
  }, [theme])

  const setTheme = useCallback((next: ThemePreference) => {
    setPreferenceState(next)
    localStorage.setItem('ui_theme', next)
  }, [])

  const value = useMemo(
    () => ({ theme, preference, serverDefault, setTheme }),
    [theme, preference, serverDefault, setTheme],
  )

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>
}

export function useTheme() {
  const ctx = useContext(ThemeContext)
  if (!ctx) throw new Error('useTheme must be used within ThemeProvider')
  return ctx
}
