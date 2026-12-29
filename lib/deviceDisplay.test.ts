// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Tests for device icons and names

import test from 'node:test'
import assert from 'node:assert/strict'

import { deviceIcon, deviceLabel } from '@/lib/deviceDisplay'
import { FiGlobe, FiSmartphone, FiTv } from 'react-icons/fi'

test('the icon follows the shape the device reported', () => {
  assert.equal(deviceIcon('tv'), FiTv)
  assert.equal(deviceIcon('phone'), FiSmartphone)
  assert.equal(deviceIcon('browser'), FiGlobe)
})

test('a shape nobody reported still gets an icon', () => {
  assert.equal(deviceIcon(undefined), FiGlobe)
  assert.equal(deviceIcon('handheld console'), FiGlobe)
})

test('the caller phrases only what the server left empty', () => {
  assert.equal(deviceLabel('Annas iPhone', 'Unknown device'), 'Annas iPhone')
  assert.equal(deviceLabel('   ', 'Unknown device'), 'Unknown device')
  assert.equal(deviceLabel(undefined, 'Unknown device'), 'Unknown device')
})
