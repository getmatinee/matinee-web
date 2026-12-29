// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Tests for the socket all subscribers share

import assert from 'node:assert/strict'
import test from 'node:test'

import { createRefCountedSocketStore } from '@/lib/socketStore'

interface Tab {
  hidden: boolean
  listeners: Set<() => void>
  show(visible: boolean): void
}

function fakeTab(): Tab {
  const tab: Tab = {
    hidden: false,
    listeners: new Set(),
    show(visible) {
      tab.hidden = !visible
      for (const listener of [...tab.listeners]) listener()
    },
  }
  const globals = globalThis as Record<string, unknown>
  globals.document = {
    get hidden() {
      return tab.hidden
    },
    addEventListener: (_: string, listener: () => void) => tab.listeners.add(listener),
    removeEventListener: (_: string, listener: () => void) => tab.listeners.delete(listener),
  }
  return tab
}

function feed(pauseWhileHidden: boolean) {
  const log: string[] = []
  const store = createRefCountedSocketStore<{ count: number }>({
    emptyState: { count: 0 },
    pauseWhileHidden,
    connect: () => {
      log.push('open')
      return { close: () => log.push('close') }
    },
  })
  return { store, log }
}

test('the first subscriber opens the socket and the last one closes it and clears the state', () => {
  fakeTab()
  const { store, log } = feed(false)
  const first = store.acquire()
  const second = store.acquire()
  store.setState({ count: 3 })
  first()
  assert.deepEqual(log, ['open'])
  assert.equal(store.getState().count, 3)
  second()
  assert.deepEqual(log, ['open', 'close'])
  assert.equal(store.getState().count, 0)
})

test('a paused feed closes in a background tab, keeps what it showed and opens again in front', () => {
  const tab = fakeTab()
  const { store, log } = feed(true)
  const release = store.acquire()
  store.setState({ count: 2 })
  tab.show(false)
  assert.deepEqual(log, ['open', 'close'])
  assert.equal(store.getState().count, 2)
  tab.show(true)
  tab.show(true)
  assert.deepEqual(log, ['open', 'close', 'open'], 'a second visible event opens no second socket')
  release()
  assert.deepEqual(log, ['open', 'close', 'open', 'close'])
  assert.equal(tab.listeners.size, 0, 'the last release stops listening to the tab')
  tab.show(false)
  tab.show(true)
  assert.equal(log.length, 4, 'a feed nobody subscribes to stays closed')
})

test('a subscriber that arrives in a background tab waits for the tab to come to the front', () => {
  const tab = fakeTab()
  tab.hidden = true
  const { store, log } = feed(true)
  const release = store.acquire()
  assert.deepEqual(log, [])
  tab.show(true)
  assert.deepEqual(log, ['open'])
  release()
})

test('a feed without the pause stays connected in a background tab', () => {
  const tab = fakeTab()
  const { store, log } = feed(false)
  const release = store.acquire()
  tab.show(false)
  assert.deepEqual(log, ['open'])
  assert.equal(tab.listeners.size, 0)
  release()
})
