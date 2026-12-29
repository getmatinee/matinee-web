// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Guards the language labels a viewer reads and whether a preference finds its track

import test from 'node:test'
import assert from 'node:assert/strict'
import { languageKey, languageName, languageNameIn, sameLanguage } from '@/lib/languageNames'

test('every ISO 639 spelling of one language shares a key', () => {
  for (const [bibliographic, terminologic] of [
    ['ger', 'deu'],
    ['fre', 'fra'],
    ['cze', 'ces'],
    ['gre', 'ell'],
    ['dut', 'nld'],
    ['chi', 'zho'],
    ['may', 'msa'],
    ['rum', 'ron'],
    ['ice', 'isl'],
    ['per', 'fas'],
  ]) {
    assert.ok(sameLanguage(bibliographic, terminologic), `${bibliographic} must match ${terminologic}`)
  }
  assert.ok(sameLanguage('fr', 'fre'))
  assert.ok(sameLanguage('fr', 'fra'))
  assert.ok(sameLanguage('de', 'ger'))
  assert.ok(sameLanguage('en-US', 'eng'))
})

test('different languages never match', () => {
  assert.ok(!sameLanguage('ger', 'eng'))
  assert.ok(!sameLanguage('spa', 'por'))
})

test('an undetermined language matches nothing, itself included', () => {
  assert.equal(languageKey('und'), '')
  assert.equal(languageKey(''), '')
  assert.equal(languageKey(null), '')
  assert.ok(!sameLanguage('und', 'und'))
  assert.ok(!sameLanguage(undefined, undefined))
})

test('tracks are named in their own language', () => {
  assert.equal(languageName('ger'), 'Deutsch')
  assert.equal(languageName('deu'), 'Deutsch')
  assert.equal(languageName('fre'), 'français')
  assert.equal(languageName('jpn'), '日本語')
  assert.equal(languageName('ara'), 'العربية')
  assert.equal(languageName('cze'), 'čeština')
  assert.equal(languageName('gre'), 'Ελληνικά')
  assert.equal(languageName('may'), 'Melayu')
  assert.equal(languageName('rum'), 'română')
  assert.equal(languageName('nob'), 'norsk bokmål')
})

test('a region or script is kept rather than flattened away', () => {
  assert.equal(languageName('pt-BR'), 'português (Brasil)')
  assert.notEqual(languageName('zh-CN'), languageName('zh-TW'))
})

test('an unknown or missing code degrades to something printable', () => {
  assert.equal(languageName('zzz'), 'ZZZ')
  assert.equal(languageName('und'), '')
  assert.equal(languageName(''), '')
  assert.equal(languageName(null), '')
})

test('a language list is named in the language of the reader', () => {
  assert.equal(languageNameIn('ger', 'en'), 'German')
  assert.equal(languageNameIn('ger', 'de'), 'Deutsch')
  assert.equal(languageNameIn('fre', 'de'), 'Französisch')
  assert.equal(languageNameIn('und', 'en'), '')
})
