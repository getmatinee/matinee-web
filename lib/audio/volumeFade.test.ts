// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Tests for volume ramps that are replaced

import assert from 'node:assert/strict'
import test, { mock } from 'node:test'

import { VolumeFader } from '@/lib/audio/volumeFade'

test('a ramp interrupted by another one still resolves', async () => {
  mock.timers.enable({ apis: ['setInterval', 'Date'] })
  try {
    const fader = new VolumeFader()
    const target = { volume: 1 }
    let firstDone = false
    const first = fader.ramp(target, 0, 200).then(() => {
      firstDone = true
    })
    mock.timers.tick(30)
    assert.equal(firstDone, false)
    const second = fader.ramp(target, 1, 60)
    await first
    assert.equal(firstDone, true)
    mock.timers.tick(90)
    await second
    assert.equal(target.volume, 1)
    assert.equal(fader.active, false)
  } finally {
    mock.timers.reset()
  }
})

test('cancel settles the running ramp and leaves the volume where it was', async () => {
  mock.timers.enable({ apis: ['setInterval', 'Date'] })
  try {
    const fader = new VolumeFader()
    const target = { volume: 1 }
    const pending = fader.ramp(target, 0, 100)
    mock.timers.tick(45)
    assert.equal(fader.active, true)
    const midway = target.volume
    fader.cancel()
    await pending
    assert.equal(fader.active, false)
    assert.equal(target.volume, midway)
    assert.ok(midway > 0 && midway < 1)
  } finally {
    mock.timers.reset()
  }
})

test('a finished ramp lands exactly on its target', async () => {
  mock.timers.enable({ apis: ['setInterval', 'Date'] })
  try {
    const fader = new VolumeFader()
    const target = { volume: 0.2 }
    const done = fader.ramp(target, 0.8, 60)
    mock.timers.tick(75)
    await done
    assert.equal(target.volume, 0.8)
    assert.equal(fader.active, false)
  } finally {
    mock.timers.reset()
  }
})
