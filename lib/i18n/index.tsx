// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Locale context. The source language ships in the bundle and the other catalogs load on demand
'use client'

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, ReactNode } from 'react'
import { api } from '@/lib/api'
import { useAuth } from '@/contexts/AuthContext'
import { Locale, LOCALE_LABELS, localeTag, normalizeLocale, SOURCE_LOCALE, SUPPORTED_LOCALES } from '@/lib/i18n/locales'
import { type Catalog, loaders, sourceCatalog } from '@/lib/i18n/loaders.generated'
import { createRequestSequence } from '@/lib/requestSequence'
import {
  DateTimeFormatters,
  HourFormat,
  makeDateTimeFormatters,
  normalizeHourFormat,
  SERVER_DATETIME_EVENT,
} from '@/lib/datetime'

// Read by translateStatic outside React, so a catalog the provider loaded serves the download queue too
const loaded: Partial<Record<Locale, Catalog>> = { [SOURCE_LOCALE]: sourceCatalog }

async function loadCatalog(locale: Locale): Promise<Catalog> {
  const cached = loaded[locale]
  if (cached) return cached
  const mod = await loaders[locale]()
  loaded[locale] = mod.default
  return mod.default
}

function translate(catalog: Catalog, key: string, vars?: Record<string, string>): string {
  let text = catalog[key] ?? sourceCatalog[key] ?? key
  if (vars) {
    Object.entries(vars).forEach(([k, v]) => {
      text = text.replace(`{${k}}`, v)
    })
  }
  return text
}

type LocaleContextValue = {
  locale: Locale
  languageTag: string
  setLocale: (locale: Locale) => void
  t: (key: string, vars?: Record<string, string>) => string
  timezone: string
  hourFormat: HourFormat
}

const LocaleContext = createContext<LocaleContextValue | undefined>(undefined)

export function LocaleProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth()
  const [active, setActive] = useState<{ locale: Locale; catalog: Catalog }>({ locale: SOURCE_LOCALE, catalog: sourceCatalog })
  const [serverDefault, setServerDefault] = useState<Locale>(SOURCE_LOCALE)
  const [timezone, setTimezone] = useState('')
  const [hourFormat, setHourFormat] = useState<HourFormat>('24')
  // Two quick switches resolve in any order, and only the newest may land
  const sequenceRef = useRef(createRequestSequence())

  // Locale and catalog change together so nothing renders strings that have not arrived, and a failed load keeps the current locale
  const applyLocale = useCallback((next: Locale) => {
    const ticket = sequenceRef.current.next()
    loadCatalog(next)
      .then((catalog) => {
        if (sequenceRef.current.isCurrent(ticket)) setActive({ locale: next, catalog })
      })
      .catch(() => {})
  }, [])

  useEffect(() => {
    document.documentElement.lang = localeTag(active.locale)
  }, [active.locale])

  useEffect(() => {
    api.get('/auth/status')
      .then(({ data }) => {
        setServerDefault(normalizeLocale(data?.default_language))
        const tz = typeof data?.timezone === 'string' ? data.timezone : ''
        const hf = normalizeHourFormat(data?.hour_format)
        setTimezone(tz)
        setHourFormat(hf)
      })
      .catch(() => {})
  }, [])

  useEffect(() => {
    const handler = (e: Event) => {
      const detail = (e as CustomEvent).detail
      if (!detail) return
      setTimezone(typeof detail.timezone === 'string' ? detail.timezone : '')
      setHourFormat(normalizeHourFormat(detail.hourFormat))
    }
    window.addEventListener(SERVER_DATETIME_EVENT, handler)
    return () => window.removeEventListener(SERVER_DATETIME_EVENT, handler)
  }, [])

  useEffect(() => {
    const stored = typeof window !== 'undefined' ? localStorage.getItem('ui_language') : null
    if (user) {
      api.get('/me/account')
        .then(({ data }) => {
          const lang = normalizeLocale(data?.ui_language || stored || serverDefault)
          applyLocale(lang)
          localStorage.setItem('ui_language', lang)
        })
        .catch(() => applyLocale(normalizeLocale(stored || serverDefault)))
    } else {
      applyLocale(normalizeLocale(stored || serverDefault))
    }
  }, [user, serverDefault, applyLocale])

  const setLocale = useCallback(
    (next: Locale) => {
      applyLocale(next)
      localStorage.setItem('ui_language', next)
    },
    [applyLocale],
  )

  const catalog = active.catalog
  const t = useCallback(
    (key: string, vars?: Record<string, string>) => translate(catalog, key, vars),
    [catalog],
  )

  const value = useMemo(
    () => ({ locale: active.locale, languageTag: localeTag(active.locale), setLocale, t, timezone, hourFormat }),
    [active.locale, setLocale, t, timezone, hourFormat]
  )

  return <LocaleContext.Provider value={value}>{children}</LocaleContext.Provider>
}

export function useTranslation() {
  const ctx = useContext(LocaleContext)
  if (!ctx) throw new Error('useTranslation must be used within LocaleProvider')
  return ctx
}

// Bound to the active locale and the server-configured time zone and hour format
export function useDateTimeFormat(): DateTimeFormatters {
  const { languageTag, timezone, hourFormat } = useTranslation()
  return useMemo(
    () => makeDateTimeFormatters(languageTag, timezone, hourFormat),
    [languageTag, timezone, hourFormat]
  )
}

// For code outside React like the download queue, falling back to the source language until the persisted locale's catalog loads
export function translateStatic(key: string, vars?: Record<string, string>): string {
  const stored = typeof window !== 'undefined' ? localStorage.getItem('ui_language') : null
  return translate(loaded[normalizeLocale(stored)] ?? sourceCatalog, key, vars)
}

export { SUPPORTED_LOCALES, LOCALE_LABELS }
export type { Locale }
