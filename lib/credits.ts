// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Rows of a detail page's credits block, leaving out provider text that would reach the viewer untranslated

export interface ExtendedDetails {
  tagline?: string
  status?: string
  homepage?: string
  original_language?: string
  production_companies?: string[]
  director?: string
  imdb_id?: string
}

export interface CreditValue {
  text?: string
  textKey?: string
  href?: string
  internal?: boolean
}

export interface CreditRow {
  labelKey: string
  values: CreditValue[]
}

// TMDB sends a series status as English text, and only these three tell a viewer something
const SERIES_STATUS: Record<string, string> = {
  'Returning Series': 'credits.statusReturning',
  Ended: 'credits.statusEnded',
  Canceled: 'credits.statusCanceled',
}

const MAX_COMPANIES = 3

export function buildCredits(
  details: ExtendedDetails | null | undefined,
  opts: { series: boolean; languageName: (code: string) => string },
): CreditRow[] {
  if (!details) return []
  const rows: CreditRow[] = []
  const director = details.director?.trim()
  if (director) rows.push({ labelKey: 'credits.directedBy', values: [{ text: director }] })
  const companies = (details.production_companies ?? []).map((c) => c.trim()).filter(Boolean).slice(0, MAX_COMPANIES)
  if (companies.length > 0) rows.push({ labelKey: 'mediaExtra.production', values: companies.map((text) => ({ text })) })
  const language = details.original_language ? opts.languageName(details.original_language) : ''
  if (language) rows.push({ labelKey: 'common.originalLanguage', values: [{ text: language }] })
  const statusKey = opts.series && details.status ? SERIES_STATUS[details.status] : undefined
  if (statusKey) rows.push({ labelKey: 'mediaExtra.status', values: [{ textKey: statusKey }] })
  const links: CreditValue[] = []
  if (details.imdb_id) links.push({ text: 'IMDb', href: `https://www.imdb.com/title/${details.imdb_id}` })
  if (details.homepage) links.push({ textKey: 'common.website', href: details.homepage })
  if (links.length > 0) rows.push({ labelKey: 'credits.links', values: links })
  return rows
}

export interface AudiobookCreditSource {
  narrator?: string | null
  book_series?: string | null
  book_number?: number | null
}

// The author already stands under the title, so the block holds who reads the book and its series
export function buildAudiobookCredits(book: AudiobookCreditSource, seriesHref?: string): CreditRow[] {
  const rows: CreditRow[] = []
  const narrator = book.narrator?.trim()
  if (narrator) rows.push({ labelKey: 'credits.narratedBy', values: [{ text: narrator }] })
  const series = book.book_series?.trim()
  if (series) {
    const text = book.book_number ? `${series} #${book.book_number}` : series
    rows.push({ labelKey: 'credits.series', values: [{ text, href: seriesHref, internal: Boolean(seriesHref) }] })
  }
  return rows
}
