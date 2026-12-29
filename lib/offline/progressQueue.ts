// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Persists playback progress by server and account and flushes with that identity

import { api, getSessionScope, getAuthToken, getApiUrl } from '@/lib/api'
import { apiErrorStatus, isServerRefusal } from '@/lib/apiError'
import { readJsonFile, writeJsonFile, OFFLINE_DIR } from '@/lib/native/capacitor'
import { createProgressQueue, permanentRejection, type QueuedProgress } from '@/lib/offline/progressQueueCore'

const PROGRESS_PATH = `${OFFLINE_DIR}/progress.json`
const queue = createProgressQueue({
  read: () => readJsonFile(PROGRESS_PATH).catch((error) => {
    if (error instanceof SyntaxError) return null
    throw error
  }),
  write: (document) => writeJsonFile(PROGRESS_PATH, document),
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
