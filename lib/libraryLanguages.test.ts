// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Tests for the metadata language options

import test from 'node:test'
import assert from 'node:assert/strict'
import { ADDITIONAL_LIBRARY_LANGUAGES, PINNED_LIBRARY_LANGUAGES, libraryLanguageCodes, libraryLanguageFor } from '@/lib/libraryLanguages'

test('a stored language the list does not offer is kept and offered first', () => {
  const codes = libraryLanguageCodes('pt-PT')
  assert.ok(codes.includes('pt-PT'))
  const custom = libraryLanguageCodes('xx-YY')
  assert.equal(custom[0], 'xx-YY')
})

test('a stored language already in the list is not duplicated', () => {
  const codes = libraryLanguageCodes('de-DE')
  assert.equal(codes.filter((code) => code === 'de-DE').length, 1)
})

test('the list carries no duplicates and starts with the pinned codes', () => {
  const codes = libraryLanguageCodes()
  assert.equal(new Set(codes).size, codes.length)
  assert.deepEqual(codes.slice(0, PINNED_LIBRARY_LANGUAGES.length), PINNED_LIBRARY_LANGUAGES)
  assert.equal(codes.length, PINNED_LIBRARY_LANGUAGES.length + ADDITIONAL_LIBRARY_LANGUAGES.length)
})

test('a new library starts in a language it can be saved with, close to the one of the interface', () => {
  for (const [shown, starts] of [['de-DE', 'de-DE'], ['de-CH', 'de-DE'], ['fr-CH', 'fr-FR'], ['en-GB', 'en-GB'], ['pt-BR', 'pt-BR'], ['ja-JP', 'en-US'], ['', 'en-US']]) {
    assert.equal(libraryLanguageFor(shown), starts, shown)
    assert.ok(libraryLanguageCodes().includes(libraryLanguageFor(shown)))
  }
})
