// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Tests which catalog a stored language, a browser tag or a server default selects

import assert from 'node:assert/strict'
import { test } from 'node:test'
import { localeTag, normalizeLocale, SOURCE_LOCALE, SUPPORTED_LOCALES } from '@/lib/i18n/locales'

test('a language value selects a catalog that exists', () => {
  const cases: [string, string | null | undefined, string][] = [
    ['a catalog id is itself', 'de_DE', 'de_DE'],
    ['a browser tag selects its catalog', 'fr-FR', 'fr_FR'],
    ['case does not matter', 'IT-it', 'it_IT'],
    ['a bare language, as older accounts store it, selects the first catalog of that language', 'de', 'de_DE'],
    ['a region without its own catalog selects the first catalog of its language', 'de-AT', 'de_DE'],
    ['a region with its own catalog selects it, not the default of its language', 'de-CH', 'de_CH'],
    ['a script subtag is not a region', 'es-Latn-MX', 'es_ES'],
    ['an unknown language selects the source language', 'pt-BR', SOURCE_LOCALE],
    ['an empty value selects the source language', '', SOURCE_LOCALE],
    ['a missing value selects the source language', null, SOURCE_LOCALE],
  ]
  for (const [name, value, want] of cases) assert.equal(normalizeLocale(value), want, name)
})

test('every catalog id becomes a tag that Intl takes', () => {
  for (const locale of SUPPORTED_LOCALES) {
    assert.match(locale, /^[a-z]{2,3}_[A-Z]{2}$/)
    assert.doesNotThrow(() => new Intl.NumberFormat(localeTag(locale)), locale)
    assert.throws(() => new Intl.NumberFormat(locale), RangeError, locale)
  }
})
