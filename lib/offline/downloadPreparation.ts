// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Bounded preparation and polling for browser downloads, including overload and missing renders

import { isAxiosError } from 'axios'
import { translateStatic } from '@/lib/i18n'

type RenderStatus = {
  status?: string
  reason?: string
  container?: string
  progress?: number
}

type Preparation = {
  prepare: () => Promise<RenderStatus>
  status: () => Promise<RenderStatus>
  checkActive: () => Promise<void>
  onProgress: (fraction: number) => void
}

export async function awaitDownloadReady(work: Preparation): Promise<string> {
  const deadline = Date.now() + 4 * 60 * 60_000
  let prepare = true
  while (Date.now() < deadline) {
    await work.checkActive()
    try {
      const state: RenderStatus = await (prepare ? work.prepare() : work.status())
      await work.checkActive()
      if (state.status === 'ready') return state.container || 'mp4'
      if (state.status === 'failed') throw new Error(state.reason || translateStatic('notifications.downloadRenderFailed'))
      if (state.status !== 'processing' && state.status !== 'none') {
        throw new Error(translateStatic('notifications.downloadInvalidStatus'))
      }
      prepare = state.status === 'none'
      work.onProgress(Math.min(Math.max(Number(state.progress ?? 0), 0), 99) / 100)
    } catch (error) {
      if (!isAxiosError(error)) throw error
      const status = error.response?.status
      if (status && status !== 408 && status !== 429 && status < 500) throw error
    }
    await new Promise((resolve) => setTimeout(resolve, 1000))
  }
  throw new Error(translateStatic('notifications.downloadRenderTimeout'))
}
