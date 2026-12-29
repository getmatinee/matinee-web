// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Languages a library can be created and edited in, one list so the edit form never rewrites the code a library was created with

export const PINNED_LIBRARY_LANGUAGES = ['en-US', 'de-DE', 'it-IT', 'es-ES', 'fr-FR']

export const ADDITIONAL_LIBRARY_LANGUAGES = [
  'ar', 'bg', 'cs', 'da', 'el', 'en-GB', 'en-CA', 'es-MX', 'et', 'fi', 'he', 'hi',
  'hr', 'hu', 'id', 'ja', 'ko', 'lt', 'lv', 'nb', 'nl', 'pl', 'pt-BR', 'pt-PT',
  'ro', 'ru', 'sk', 'sl', 'sv', 'th', 'tr', 'uk', 'vi', 'zh-CN', 'zh-TW',
]

// Pinned codes first. Callers add a stored language missing from here themselves
export function libraryLanguageCodes(current?: string): string[] {
  const codes = [...PINNED_LIBRARY_LANGUAGES, ...ADDITIONAL_LIBRARY_LANGUAGES]
  if (current && !codes.includes(current)) {
    return [current, ...codes]
  }
  return codes
}

// The language metadata starts in, read from the language of the interface, such as de-CH for a library in de-DE
export function libraryLanguageFor(languageTag: string): string {
  const codes = libraryLanguageCodes()
  if (codes.includes(languageTag)) return languageTag
  const base = languageTag.split('-')[0]
  return PINNED_LIBRARY_LANGUAGES.find((code) => code.startsWith(`${base}-`)) ?? 'en-US'
}
