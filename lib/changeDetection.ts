// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Folds the libraries that follow their folders the same way into one change detection status row and words its caption

import type { LibraryWatch } from '@/lib/jobsFeed'

export interface WatchGroup {
  key: string
  mode: LibraryWatch['mode']
  reason?: string
  fs?: string
  names: string[]
}

export interface CaptionPart {
  key: string
  vars: Record<string, string>
}

const REASON_KEYS: Record<string, string> = {
  network: 'changeDetection.reason.network',
  watch_limit: 'changeDetection.reason.watchLimit',
  instance_limit: 'changeDetection.reason.instanceLimit',
  watch_denied: 'changeDetection.reason.watchDenied',
  unsupported: 'changeDetection.reason.unsupported',
  notify_failed: 'changeDetection.reason.notifyFailed',
  unreachable: 'changeDetection.reason.unreachable',
  library_off: 'changeDetection.reason.libraryOff',
}

// Only these sentences name one library or one folder, the others read the same under several names
const REASON_KEYS_MANY: Record<string, string> = {
  unreachable: 'changeDetection.reason.unreachableMany',
  library_off: 'changeDetection.reason.libraryOffMany',
}

// Mode, reason and filesystem are everything the status row shows, so libraries that agree on all three share a row in library order
export function groupLibraryWatches(libraries: LibraryWatch[]): WatchGroup[] {
  const groups = new Map<string, WatchGroup>()
  for (const watch of libraries) {
    const key = JSON.stringify([watch.mode, watch.reason ?? '', watch.fs ?? ''])
    const group = groups.get(key)
    if (group) group.names.push(watch.library_name)
    else groups.set(key, { key, mode: watch.mode, reason: watch.reason, fs: watch.fs, names: [watch.library_name] })
  }
  return [...groups.values()]
}

export function watchCaption(group: WatchGroup, pollMinutes: number): CaptionPart[] {
  const several = group.names.length > 1
  const parts: CaptionPart[] = []
  const reasonKey = group.reason ? (several && REASON_KEYS_MANY[group.reason]) || REASON_KEYS[group.reason] : undefined
  if (reasonKey) parts.push({ key: reasonKey, vars: { fs: group.fs ?? '' } })
  if (group.mode === 'poll') {
    parts.push({ key: several ? 'changeDetection.pollEveryMany' : 'changeDetection.pollEvery', vars: { count: String(pollMinutes) } })
  }
  return parts
}
