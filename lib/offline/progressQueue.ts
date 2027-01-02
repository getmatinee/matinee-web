// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Persists playback progress by server and account and flushes with that identity

import { api, getSessionScope, getAuthToken, getApiUrl } from '@/lib/api'
import { apiErrorStatus, isServerRefusal } from '@/lib/apiError'
import { readJsonFile, writeJsonFile, OFFLINE_DIR } from '@/lib/native/capacitor'
import { isNativeApp } from '@/lib/runtimeConfig'
import { createProgressQueue, permanentRejection, type ProgressDocument, type QueuedProgress } from '@/lib/offline/progressQueueCore'

const PROGRESS_PATH = `${OFFLINE_DIR}/progress.json`
const BROWSER_KEY = 'matinee.progressQueue'

// Without browser storage the queue lasts until the page closes
function readBrowserQueue(): unknown {
  try {
    return JSON.parse(localStorage.getItem(BROWSER_KEY) ?? 'null')
  } catch {
    return null
  }
}

function writeBrowserQueue(document: ProgressDocument): void {
  const waiting = Object.values(document.scopes).some((entries) => Object.keys(entries).length > 0)
  try {
    if (waiting) localStorage.setItem(BROWSER_KEY, JSON.stringify(document))
    else localStorage.removeItem(BROWSER_KEY)
  } catch {
  }
}

const queue = createProgressQueue({
  read: async () => {
    if (!isNativeApp()) return readBrowserQueue()
    try {
      return await readJsonFile(PROGRESS_PATH)
    } catch (error) {
      if (error instanceof SyntaxError) return null
      throw error
    }
  },
  write: async (document) => {
    if (isNativeApp()) await writeJsonFile(PROGRESS_PATH, document)
    else writeBrowserQueue(document)
  },
})

export async function queueProgress(entry: Omit<QueuedProgress, 'client_timestamp'>, scope: string | null): Promise<void> {
  if (!scope) return
  await queue.enqueue(scope, entry)
}

export async function getQueuedProgress(mediaFileId: string): Promise<QueuedProgress | undefined> {
  const scope = getSessionScope()
  return scope ? queue.get(scope, mediaFileId) : undefined
}

export async function flushProgressQueue(): Promise<boolean> {
  const scope = getSessionScope()
  if (!scope) return true
  const config = { expectedSession: { scope, token: getAuthToken()!, baseURL: getApiUrl() }, skipAuthRedirect: true, noCache: true }
  return queue.flush(scope, {
    async batch(entries) {
      try {
        await api.post('/playback/state/batch', { entries }, config)
        return true
      } catch (error) {
        if (permanentRejection({ status: apiErrorStatus(error), refused: isServerRefusal(error) })) return false
        throw error
      }
    },
    async one(entry) {
      try {
        await api.put('/playback/state', entry, config)
      } catch (error) {
        throw { status: apiErrorStatus(error), refused: isServerRefusal(error) }
      }
    },
  })
}
