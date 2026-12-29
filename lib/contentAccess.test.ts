// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Tests for hiding admin actions in kids mode

import assert from 'node:assert/strict'
import test from 'node:test'

import { canManageContent } from '@/lib/contentAccess'

test('an admin outside kids mode may manage content', () => {
  assert.equal(canManageContent({ is_admin: true }, { kidsModeActive: false }), true)
})

test('kids mode hides the affordances from an admin', () => {
  assert.equal(canManageContent({ is_admin: true }, { kidsModeActive: true }), false)
})

test('a regular user never manages content', () => {
  assert.equal(canManageContent({ is_admin: false }, { kidsModeActive: false }), false)
  assert.equal(canManageContent(null, { kidsModeActive: false }), false)
})
