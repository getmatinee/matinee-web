// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Tests for how often an open page may ask again

import assert from 'node:assert/strict'
import test from 'node:test'
import { revalidateDue } from '@/lib/useRevalidateWhileVisible'

const NOW = 10_000_000

for (const { name, ageMs, due } of [
  { name: 'a tab flipped back within a minute does not ask again', ageMs: 59_999, due: false },
  { name: 'a tab that returns after a minute asks', ageMs: 60_000, due: true },
  { name: 'the five minute tick always asks', ageMs: 300_000, due: true },
]) {
  test(name, () => {
    assert.equal(revalidateDue(NOW - ageMs, NOW), due)
  })
}
