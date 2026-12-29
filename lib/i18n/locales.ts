// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Locale normalization and the form of a catalog id that Intl takes

import { SUPPORTED_LOCALES, type Locale } from '@/lib/i18n/languages.generated'

export { LOCALE_LABELS, SUPPORTED_LOCALES } from '@/lib/i18n/languages.generated'
export type { Locale }

export const SOURCE_LOCALE: Locale = SUPPORTED_LOCALES[0]

// Regions without a catalog get the first one of their language, an unknown language gets English
export function normalizeLocale(value?: string | null): Locale {
  const [language = '', region = ''] = (value ?? '').trim().replace(/-/g, '_').split('_')
  const id = `${language.toLowerCase()}_${region.toUpperCase()}`
  return (
    SUPPORTED_LOCALES.find((locale) => locale === id) ??
    SUPPORTED_LOCALES.find((locale) => locale.startsWith(`${language.toLowerCase()}_`)) ??
    SOURCE_LOCALE
  )
}

// BCP 47 form, since Intl and the lang attribute reject the underscore
export function localeTag(locale: Locale): string {
  return locale.replace('_', '-')
}
