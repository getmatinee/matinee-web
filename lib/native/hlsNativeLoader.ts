// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// hls.js loader for the native shell. CapacitorHttp patches window.fetch and corrupts binary segments, so requests use the original window.CapacitorWebFetch

import { LoadStats } from 'hls.js'
import type {
  Loader,
  LoaderCallbacks,
  LoaderConfiguration,
  LoaderContext,
  LoaderStats,
} from 'hls.js'

type FetchFn = typeof fetch

function nativeFetch(): FetchFn {
  const original = (window as unknown as { CapacitorWebFetch?: FetchFn }).CapacitorWebFetch
  return original ?? window.fetch.bind(window)
}

class FetchError extends Error {
  constructor(
    message: string,
    public code: number,
    public details: Response | null,
  ) {
    super(message)
  }
}

// Modeled on hls.js' FetchLoader, which hardcodes the patched self.fetch
export class NativeFetchLoader implements Loader<LoaderContext> {
  context: LoaderContext | null = null
  stats: LoaderStats
  private controller: AbortController
  private callbacks: LoaderCallbacks<LoaderContext> | null = null
  private response: Response | null = null
  private requestTimeout: ReturnType<typeof setTimeout> | undefined

  constructor() {
    this.controller = new AbortController()
    this.stats = new LoadStats()
  }

  destroy(): void {
    this.callbacks = this.context = null
    this.abortInternal()
    this.response = null
  }

  private abortInternal(): void {
    if (!this.stats.loading.end) {
      this.stats.aborted = true
      this.controller.abort()
    }
  }

  abort(): void {
    this.abortInternal()
    this.callbacks?.onAbort?.(this.stats, this.context as LoaderContext, this.response)
  }

  load(
    context: LoaderContext,
    config: LoaderConfiguration,
    callbacks: LoaderCallbacks<LoaderContext>,
  ): void {
    const stats = this.stats
    if (stats.loading.start) {
      throw new Error('Loader can only be used once.')
    }
    stats.loading.start = performance.now()

    const headers = new Headers({ ...context.headers })
    if (context.rangeEnd) {
      headers.set('Range', `bytes=${context.rangeStart ?? 0}-${context.rangeEnd - 1}`)
    }
    const init: RequestInit = {
      method: 'GET',
      mode: 'cors',
      credentials: 'same-origin',
      signal: this.controller.signal,
      headers,
    }

    const isArrayBuffer = context.responseType === 'arraybuffer'
    const { maxTimeToFirstByteMs, maxLoadTimeMs } = config.loadPolicy
    this.context = context
    this.callbacks = callbacks

    clearTimeout(this.requestTimeout)
    const firstByteTimeout =
      maxTimeToFirstByteMs && Number.isFinite(maxTimeToFirstByteMs)
        ? maxTimeToFirstByteMs
        : maxLoadTimeMs
    this.requestTimeout = setTimeout(() => {
      if (this.callbacks) {
        this.abortInternal()
        this.callbacks.onTimeout(stats, context, this.response)
      }
    }, firstByteTimeout)

    nativeFetch()(context.url, init)
      .then((response): Promise<string | ArrayBuffer> => {
        this.response = response
        const first = Math.max(performance.now(), stats.loading.start)
        clearTimeout(this.requestTimeout)
        this.requestTimeout = setTimeout(
          () => {
            if (this.callbacks) {
              this.abortInternal()
              this.callbacks.onTimeout(stats, context, this.response)
            }
          },
          maxLoadTimeMs - (first - stats.loading.start),
        )
        if (!response.ok) {
          throw new FetchError(
            response.statusText || 'fetch, bad network response',
            response.status,
            response,
          )
        }
        stats.loading.first = first
        const contentLength = response.headers.get('Content-Length')
        if (contentLength) stats.total = parseInt(contentLength, 10)
        return isArrayBuffer ? response.arrayBuffer() : response.text()
      })
      .then((data) => {
        const response = this.response
        if (!response || !this.callbacks) return
        clearTimeout(this.requestTimeout)
        stats.loading.end = Math.max(performance.now(), stats.loading.first)
        const size = typeof data === 'string' ? data.length : data.byteLength
        if (size) {
          stats.loaded = stats.total = size
        }
        // Match XhrLoader, where progress fires once, for binary payloads only
        if (typeof data !== 'string') {
          this.callbacks.onProgress?.(stats, context, data, response)
        }
        this.callbacks.onSuccess({ url: response.url, data, code: response.status }, stats, context, response)
      })
      .catch((error: unknown) => {
        clearTimeout(this.requestTimeout)
        if (stats.aborted || !this.callbacks) return
        // CORS and network failures have no status code, so report 0 like XhrLoader
        const code = (error as FetchError)?.code || 0
        const text = (error as Error)?.message || null
        this.callbacks.onError(
          { code, text: text as string },
          context,
          (error as FetchError)?.details ?? null,
          stats,
        )
      })
  }

  getCacheAge(): number | null {
    const age = this.response?.headers.get('age')
    return age ? parseFloat(age) : null
  }

  getResponseHeader(name: string): string | null {
    return this.response ? this.response.headers.get(name) : null
  }
}
