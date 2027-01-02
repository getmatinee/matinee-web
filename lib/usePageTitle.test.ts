// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Tests for the name a page gives its browser tab

import assert from 'node:assert/strict'
import test from 'node:test'
import { SITE_TITLE } from '@/lib/product'
import { pageTitle } from '@/lib/usePageTitle'

test('a page carries its own name ahead of the product', () => {
  assert.equal(pageTitle('Night Train'), 'Night Train | Matinee')
  assert.equal(pageTitle('  Night Train '), 'Night Train | Matinee')
})

test('spaces in a name collapse the way the browser reads its title back', () => {
  assert.equal(pageTitle('Night  Train\n(2019)'), 'Night Train (2019) | Matinee')
})

test('a page without a name yet keeps the title of the site', () => {
  for (const name of ['', '  ', null, undefined]) assert.equal(pageTitle(name), SITE_TITLE)
})
