// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Bounded polling for the seek previews the server is still generating

import { apiErrorStatus } from '@/lib/apiError'

import type { TrickplayManifest } from '@/lib/trickplay'

type Manifest = Partial<TrickplayManifest>

const POLL_INTERVAL_MS = 15000
const POLL_DEADLINE_MS = 30 * 60 * 1000
const REQUEST_TIMEOUT_MS = 10000

// Anything short of a manifest the crop code can use counts as not ready yet
function complete(manifest: Manifest): manifest is TrickplayManifest {
  const { interval, count, width, height, columns, rows } = manifest
  return Boolean(manifest.ready) && typeof manifest.url_template === 'string' &&
    [interval, count, width, height, columns, rows].every((value) => typeof value === 'number' && value > 0)
}

// Transient failures retry. A refused or unknown file and the deadline end through gaveUp, while the returned stop aborts quietly
export function pollTrickplay(
  load: (signal: AbortSignal) => Promise<Manifest>,
  ready: (manifest: TrickplayManifest) => void,
  gaveUp?: () => void,
): () => void {
  let stopped = false
  let timer: ReturnType<typeof setTimeout> | undefined
  let request: AbortController | undefined
  const deadline = Date.now() + POLL_DEADLINE_MS
  const stop = () => {
    stopped = true
    clearTimeout(timer)
    request?.abort()
  }
  const giveUp = () => {
    stop()
    gaveUp?.()
  }
  const check = async () => {
    if (stopped) return
    if (Date.now() >= deadline) {
      giveUp()
      return
    }
    request = new AbortController()
    const timeout = setTimeout(() => request?.abort(), Math.min(REQUEST_TIMEOUT_MS, deadline - Date.now()))
    try {
      const manifest = await load(request.signal)
      if (stopped) return
      if (complete(manifest)) {
        stop()
        ready(manifest)
        return
      }
    } catch (err) {
      const status = apiErrorStatus(err)
      if (!stopped && (status === 401 || status === 403 || status === 404)) giveUp()
    } finally {
      clearTimeout(timeout)
    }
    if (stopped) return
    if (Date.now() < deadline) timer = setTimeout(check, POLL_INTERVAL_MS)
    else giveUp()
  }
  void check()
  return stop
}
