// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Tests for when the sidebar stays open

import test, { mock } from 'node:test'
import assert from 'node:assert/strict'
import { COLLAPSE_DELAY_MS, createHoverLatch, readSidebarPinned, sidebarExpanded } from '@/lib/sidebarPin'

function latch() {
  const reports: boolean[] = []
  const hold = createHoverLatch((hovered) => reports.push(hovered))
  return { hold, reports }
}

test('a pointer returning within the delay never reports a collapse', () => {
  mock.timers.enable({ apis: ['setTimeout'] })
  try {
    const { hold, reports } = latch()
    hold.enter()
    hold.leave()
    mock.timers.tick(COLLAPSE_DELAY_MS - 1)
    hold.enter()
    mock.timers.tick(COLLAPSE_DELAY_MS * 2)
    assert.deepEqual(reports, [true])
  } finally {
    mock.timers.reset()
  }
})

test('the collapse lands after the delay and not a tick earlier', () => {
  mock.timers.enable({ apis: ['setTimeout'] })
  try {
    const { hold, reports } = latch()
    hold.enter()
    hold.leave()
    mock.timers.tick(COLLAPSE_DELAY_MS - 1)
    assert.deepEqual(reports, [true])
    mock.timers.tick(1)
    assert.deepEqual(reports, [true, false])
  } finally {
    mock.timers.reset()
  }
})

test('dispose drops a pending collapse', () => {
  mock.timers.enable({ apis: ['setTimeout'] })
  try {
    const { hold, reports } = latch()
    hold.enter()
    hold.leave()
    hold.dispose()
    mock.timers.tick(COLLAPSE_DELAY_MS * 2)
    assert.deepEqual(reports, [true])
  } finally {
    mock.timers.reset()
  }
})

test('an open menu holds the sidebar open', () => {
  assert.ok(sidebarExpanded({ pinned: false, hovered: false, focusWithin: false, menuOpen: true }))
})

test('keyboard focus inside holds the sidebar open', () => {
  assert.ok(sidebarExpanded({ pinned: false, hovered: false, focusWithin: true, menuOpen: false }))
})

test('unpinned with nothing inside rests collapsed', () => {
  assert.ok(!sidebarExpanded({ pinned: false, hovered: false, focusWithin: false, menuOpen: false }))
})

test('no readable storage means pinned', () => {
  assert.equal(readSidebarPinned(), true)
})
