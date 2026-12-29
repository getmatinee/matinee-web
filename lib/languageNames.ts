// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Names and compares the language codes of media files through Intl, which knows every language a hand-kept table would miss

// ISO 639-2 gives these 20 languages a bibliographic code for Matroska and a terminological one for mp4, and Intl folds neither onto the other
const BIBLIOGRAPHIC_TO_TERMINOLOGIC: Record<string, string> = {
  alb: 'sqi',
  arm: 'hye',
  baq: 'eus',
  bur: 'mya',
  chi: 'zho',
  cze: 'ces',
  dut: 'nld',
  fre: 'fra',
  geo: 'kat',
  ger: 'deu',
  gre: 'ell',
  ice: 'isl',
  mac: 'mkd',
  mao: 'mri',
  may: 'msa',
  per: 'fas',
  rum: 'ron',
  slo: 'slk',
  tib: 'bod',
  wel: 'cym',
}

// Keeps any script or region the file carried so pt-BR and zh-CN stay apart from pt and zh
function languageTag(code?: string | null): string {
  if (!code) return ''
  const trimmed = code.trim().toLowerCase().replace(/_/g, '-')
  if (!trimmed || trimmed === 'und') return ''
  const [base, ...rest] = trimmed.split('-')
  return [BIBLIOGRAPHIC_TO_TERMINOLOGIC[base] ?? base, ...rest].join('-')
}

// Every spelling such as fr, fra and fre shares one key, and an undetermined or missing language yields the empty string, which never matches
export function languageKey(code?: string | null): string {
  const base = languageTag(code).split('-')[0] ?? ''
  if (!base) return ''
  try {
    // Intl canonicalizes the three-letter forms onto their two-letter equivalent
    return new Intl.Locale(base).language || base
  } catch {
    return base
  }
}

export function sameLanguage(a?: string | null, b?: string | null): boolean {
  const key = languageKey(a)
  return key !== '' && key === languageKey(b)
}

// The language's own name, as streaming services label tracks, so a viewer finds "Deutsch" whatever the interface language
export function languageName(code?: string | null): string {
  const tag = languageTag(code)
  if (!tag) return ''
  const named = displayName(tag, tag)
  if (named) return named
  return tag.length <= 3 ? tag.toUpperCase() : code!.trim()
}

// For language pickers rather than track labels
export function languageNameIn(code: string | null | undefined, locale: string): string {
  const tag = languageTag(code)
  if (!tag) return ''
  return displayName(tag, locale) || languageName(tag)
}

function displayName(tag: string, locale: string): string {
  try {
    if (typeof Intl === 'undefined' || typeof Intl.DisplayNames === 'undefined') return ''
    const name = new Intl.DisplayNames([locale], { type: 'language' }).of(tag)
    // Intl echoes the tag back when it knows no name for it
    if (!name || name.toLowerCase() === tag.toLowerCase()) return ''
    return name
  } catch {
    return ''
  }
}
