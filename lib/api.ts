// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Axios API client with base-URL resolution, the auth and refresh interceptors and a short-TTL response cache

import { progressScope } from '@/lib/offline/progressQueueCore'
import axios, { AxiosError, type AxiosRequestConfig } from 'axios'
import { getServerBaseUrl, isNativeApp } from '@/lib/runtimeConfig'
import { loginPath } from '@/lib/authRedirect'

declare module 'axios' {
  export interface AxiosRequestConfig {
    skipAuthRedirect?: boolean
    noCache?: boolean
    expectedSession?: { scope: string | null; token: string; baseURL: string }
  }
}

export function getApiUrl(): string {
  const fromEnv = process.env.NEXT_PUBLIC_API_URL?.trim()
  if (fromEnv) {
    const base = fromEnv.replace(/\/+$/, '')
    return base.endsWith('/api') ? base : `${base}/api`
  }
  if (typeof window !== 'undefined') {
    if (isNativeApp()) {
      const server = getServerBaseUrl()
      return server ? `${server.replace(/\/+$/, '')}/api` : 'http://localhost/api'
    }
    const { protocol, hostname, port, origin } = window.location
    if (port === '3000') {
      return `${protocol}//${hostname}:8080/api`
    }
    return `${origin.replace(/\/$/, '')}/api`
  }
  return 'http://localhost:8080/api'
}

export function getSessionScope(): string | null {
  if (typeof window === 'undefined' || !getAuthToken()) return null
  try {
    const user = JSON.parse(localStorage.getItem('user') ?? 'null')
    return typeof user?.id === 'string' ? progressScope(getApiUrl(), user.id) : null
  } catch { return null }
}

export function getApiBaseUrl(): string {
  return getApiUrl().replace(/\/api$/, '')
}

// Compared against the server's api_version by the native connect flow and the shell banner
export const SUPPORTED_API_LEVEL = 3

// Takes a path below /api, so '/health' becomes 'https://host/api/health'
export function apiUrl(path: string): string {
  return `${getApiUrl()}${path}`
}

// Takes a server-returned path, which is always rooted at /api
export function resolveStreamUrl(path: string): string {
  return `${getApiBaseUrl()}${path}`
}

export function streamTokenFromUrl(url: string): string | null {
  try {
    const base = typeof window !== 'undefined' ? window.location.origin : 'http://localhost'
    return new URL(url, base).searchParams.get('token')
  } catch {
    return null
  }
}

let authRedirectSuppressed = false
export function setAuthRedirectSuppressed(suppressed: boolean): void {
  authRedirectSuppressed = suppressed
}

export function getAuthToken(): string | null {
  if (typeof window === 'undefined') return null
  return localStorage.getItem('token')
}

// Native device tokens never expire, and anything that is not a three-part JWT counts as expired so it gets refreshed
export function tokenLooksExpired(token: string | null, now = Date.now()): boolean {
  if (!token) return true
  if (token.startsWith('mtk_')) return false
  const parts = token.split('.')
  if (parts.length !== 3) return true
  try {
    const payload = JSON.parse(atob(parts[1].replace(/-/g, '+').replace(/_/g, '/')))
    return typeof payload.exp === 'number' && payload.exp * 1000 <= now
  } catch {
    return true
  }
}

export function isAuthTokenExpired(): boolean {
  return tokenLooksExpired(getAuthToken())
}

export function expireSession(): void {
  if (typeof window === 'undefined') return
  localStorage.removeItem('token')
  localStorage.removeItem('refresh_token')
  localStorage.removeItem('user')
  clearAssetToken()
  if (isNativeApp()) {
    window.dispatchEvent(new CustomEvent('matinee:session-expired'))
  } else if (!window.location.pathname.startsWith('/login')) {
    window.location.href = loginPath(`${window.location.pathname}${window.location.search ?? ''}${window.location.hash ?? ''}`)
  }
}

function getRefreshToken(): string | null {
  if (typeof window === 'undefined') return null
  return localStorage.getItem('refresh_token')
}

// Captured credentials keep local storage changes from redirecting a pending sign-out
export async function revokeCredentials(baseURL: string, refreshToken: string | null, accessToken: string | null): Promise<void> {
  if (!refreshToken && !accessToken) return
  await axios.post(`${baseURL}/auth/logout`, {
    refresh_token: refreshToken ?? undefined,
    device_token: accessToken?.startsWith('mtk_') ? accessToken : undefined,
  }, { timeout: 5000, headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : undefined })
}

export function revokeSession(): void {
  if (typeof window === 'undefined') return
  const token = getAuthToken()
  void revokeCredentials(getApiUrl(), getRefreshToken(), token).catch(() => {})
}

let refreshInFlight: Promise<boolean> | null = null

// User is null when the refresh reply carried none
export interface TokenRefreshedDetail {
  token: string
  user: unknown
}

// Must stay well inside the server's grace for a rotated refresh token, or one stalled connection wedges every later refresh
const REFRESH_TIMEOUT_MS = 20000

export function refreshSession(): Promise<boolean> {
  if (refreshInFlight) return refreshInFlight
  const refreshToken = getRefreshToken()
  if (!refreshToken) return Promise.resolve(false)
  const server = getApiUrl()
  const sessionChanged = () => server !== getApiUrl() || refreshToken !== getRefreshToken()
  const useCurrentSession = () => {
    if (server === getApiUrl() && getRefreshToken() && !isAuthTokenExpired()) return true
    throw new Error('Session changed during refresh')
  }
  refreshInFlight = axios.post(`${server}/auth/refresh`, { refresh_token: refreshToken }, { timeout: REFRESH_TIMEOUT_MS })
    .then(({ data }) => {
      if (sessionChanged()) return useCurrentSession()
      if (!data?.token) return false
      localStorage.setItem('token', data.token)
      if (data.refresh_token) localStorage.setItem('refresh_token', data.refresh_token)
      if (data.user) localStorage.setItem('user', JSON.stringify(data.user))
      window.dispatchEvent(new CustomEvent<TokenRefreshedDetail>('matinee:token-refreshed', { detail: { token: data.token, user: data.user ?? null } }))
      // An asset request still in flight under the expired session would discard its answer, so the renewal waits for it
      void (assetTokenRequest ?? Promise.resolve()).then(() => ensureAssetToken())
      return true
    })
    .catch((error: unknown) => {
      if (sessionChanged()) return useCurrentSession()
      const status = (error as AxiosError)?.response?.status
      if (status === 400 || status === 401 || status === 403) {
        localStorage.removeItem('refresh_token')
        return false
      }
      throw error
    })
    .finally(() => {
      refreshInFlight = null
    })
  return refreshInFlight
}

export function getDeviceId(): string | null {
  if (typeof window === 'undefined') return null
  let id = localStorage.getItem('matinee_device_id')
  if (!id) {
    id = generateUUID()
    localStorage.setItem('matinee_device_id', id)
  }
  return id
}

export function generateUUID(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID()
  }
  const bytes = new Uint8Array(16)
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes)
  } else {
    for (let i = 0; i < 16; i++) bytes[i] = Math.floor(Math.random() * 256)
  }
  bytes[6] = (bytes[6] & 0x0f) | 0x40
  bytes[8] = (bytes[8] & 0x3f) | 0x80
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0'))
  return `${hex.slice(0, 4).join('')}-${hex.slice(4, 6).join('')}-${hex.slice(6, 8).join('')}-${hex.slice(8, 10).join('')}-${hex.slice(10, 16).join('')}`
}

const ASSET_TOKEN_KEY = 'asset_token'
const ASSET_TOKEN_RENEW_MS = 60 * 60 * 1000
const ASSET_TOKEN_RETRY_MS = 15000
let assetToken: { token: string; expiresAt: number } | null = null
let assetTokenRequest: Promise<void> | null = null
let assetTokenRetryAt = 0
let assetTokenRetryTimer: ReturnType<typeof setTimeout> | undefined
const assetTokenListeners = new Set<() => void>()

function readStoredAssetToken(): { token: string; expiresAt: number } | null {
  if (typeof window === 'undefined') return null
  try {
    const raw = localStorage.getItem(ASSET_TOKEN_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw)
    if (typeof parsed?.token !== 'string' || typeof parsed?.expiresAt !== 'number') return null
    return parsed
  } catch {
    return null
  }
}

export function getAssetToken(): string | null {
  if (!assetToken) assetToken = readStoredAssetToken()
  if (assetToken && assetToken.expiresAt - Date.now() > 0) {
    if (assetToken.expiresAt - Date.now() < ASSET_TOKEN_RENEW_MS) void ensureAssetToken()
    return assetToken.token
  }
  void ensureAssetToken()
  return null
}

// Images drawn while no asset token was held listen here, since their URL could not be built yet
export function onAssetTokenChange(listener: () => void): () => void {
  assetTokenListeners.add(listener)
  return () => {
    assetTokenListeners.delete(listener)
  }
}

export function adoptAssetToken(token: string, expiresAt: number): void {
  assetToken = { token, expiresAt }
  if (typeof window !== 'undefined') localStorage.setItem(ASSET_TOKEN_KEY, JSON.stringify(assetToken))
  for (const listener of assetTokenListeners) listener()
}

export function clearAssetToken(): void {
  assetToken = null
  assetTokenRetryAt = 0
  clearTimeout(assetTokenRetryTimer)
  assetTokenRetryTimer = undefined
  if (typeof window !== 'undefined') localStorage.removeItem(ASSET_TOKEN_KEY)
}

// Reminting a working token would change every image URL and throw away the browser cache
function assetTokenFresh(): boolean {
  if (!assetToken) assetToken = readStoredAssetToken()
  return Boolean(assetToken && assetToken.expiresAt - Date.now() > ASSET_TOKEN_RENEW_MS)
}

// Every image drawn without a token asks for one, so a failed request waits out a pause before the next
export function ensureAssetToken(force = false): Promise<void> {
  if (assetTokenRequest || !getAuthToken()) return assetTokenRequest ?? Promise.resolve()
  if (!force && (assetTokenFresh() || Date.now() < assetTokenRetryAt)) return Promise.resolve()
  const session = getAuthToken()
  const server = getApiUrl()
  const stillCurrent = () => session === getAuthToken() && server === getApiUrl()
  assetTokenRequest = api
    .get('/me/asset-token', { noCache: true })
    .then(({ data }) => {
      if (stillCurrent() && typeof data?.token === 'string') adoptAssetToken(data.token, Date.parse(data.expires_at) || Date.now() + 11 * 60 * 60 * 1000)
    })
    .catch(() => {
      if (!stillCurrent()) return
      assetTokenRetryAt = Date.now() + ASSET_TOKEN_RETRY_MS
      // Images waiting for a token draw nothing that could fail and ask again, so the next attempt has to come from here
      clearTimeout(assetTokenRetryTimer)
      assetTokenRetryTimer = setTimeout(() => {
        assetTokenRetryTimer = undefined
        assetTokenRetryAt = 0
        if (assetTokenListeners.size > 0) void ensureAssetToken()
      }, ASSET_TOKEN_RETRY_MS)
    })
    .finally(() => {
      assetTokenRequest = null
    })
  return assetTokenRequest
}

export function resolveAssetUrl(
  path?: string | null,
  token?: string | null,
  version?: string | number | null,
  width?: number,
): string | undefined {
  if (!path) return undefined
  let url: string
  if (path.startsWith('http') || path.startsWith('capacitor://')) {
    url = path
  } else {
    const authToken = token ?? getAssetToken()
    // The asset endpoint refuses every request without a token, so such a URL would only be a broken image
    if (!authToken) return undefined
    url = `${getApiBaseUrl()}${path}`
    url += `${url.includes('?') ? '&' : '?'}token=${encodeURIComponent(authToken)}`
    if (width) {
      url += `${url.includes('?') ? '&' : '?'}w=${width}`
    }
  }
  if (version) {
    const v = typeof version === 'string' ? Date.parse(version) || version : version
    url += `${url.includes('?') ? '&' : '?'}v=${encodeURIComponent(String(v))}`
  }
  return url
}

// Without it a server that accepts the connection and then goes quiet leaves the app on its loading screen
const REQUEST_TIMEOUT_MS = 30000

export const api = axios.create({
  baseURL: getApiUrl(),
  timeout: REQUEST_TIMEOUT_MS,
  headers: {
    'Content-Type': 'application/json',
  },
})

const requestCache = new Map<string, { promise: Promise<any>; timestamp: number }>()
const CACHE_TTL = 2000
const HOT_TTLS: Array<{ prefix: string; ttl: number }> = [
  { prefix: '/genres', ttl: 5 * 60 * 1000 },
  { prefix: '/libraries', ttl: 60 * 1000 },
  { prefix: '/me/account', ttl: 60 * 1000 },
  { prefix: '/playback/recent', ttl: 15 * 1000 },
]
const responseCache = new Map<string, { path: string; data: any; headers: any; expires: number }>()
let cacheGeneration = 0

function requestPath(url?: string): string {
  return (url ?? '').split('?')[0]
}

function hotTtl(url?: string): number | undefined {
  const path = requestPath(url)
  return HOT_TTLS.find(({ prefix }) => path.startsWith(prefix))?.ttl
}

// Cached listings a mutation invalidates although they share none of its path, such as the library counts after a media edit
const MUTATION_DEPENDENTS: Record<string, string[]> = {
  '/admin': ['/libraries', '/genres', '/playback/recent', '/media', '/tv'],
  '/music': ['/libraries', '/playback'],
  '/playback': ['/libraries'],
  '/lists': ['/playback/recent', '/music/recent'],
  '/playlists': ['/playback/recent', '/music/recent'],
}

// Asks with a POST only because the list of ids is too long for a URL
const READING_POST = '/playback/summary'

export function mutationPurgePrefixes(url?: string): string[] {
  const path = requestPath(url)
  if (path === READING_POST) return []
  const segment = path.split('/').filter(Boolean)[0]
  if (!segment) return []
  const own = `/${segment}`
  return [own, ...(MUTATION_DEPENDENTS[own] ?? [])]
}

export function invalidateApiCache(prefix: string): void {
  cacheGeneration++
  responseCache.forEach((entry, key) => {
    if (entry.path.startsWith(prefix)) {
      responseCache.delete(key)
    }
  })
  requestCache.forEach((_entry, key) => {
    if (key.startsWith(`GET_${prefix}`)) {
      requestCache.delete(key)
    }
  })
}

// The sweep runs only while something is cached, so an idle tab keeps no timer
let cacheSweep: ReturnType<typeof setInterval> | null = null

function sweepCaches(): void {
  const now = Date.now()
  requestCache.forEach((value, key) => {
    if (now - value.timestamp > CACHE_TTL) requestCache.delete(key)
  })
  responseCache.forEach((value, key) => {
    if (now > value.expires) responseCache.delete(key)
  })
  if (requestCache.size === 0 && responseCache.size === 0 && cacheSweep) {
    clearInterval(cacheSweep)
    cacheSweep = null
  }
}

function ensureCacheSweep(): void {
  if (cacheSweep || typeof window === 'undefined') return
  cacheSweep = setInterval(sweepCaches, 5000)
}

api.interceptors.request.use((config) => {
  if (config.expectedSession && (config.expectedSession.scope !== getSessionScope() || config.expectedSession.baseURL !== getApiUrl())) {
    return Promise.reject(new AxiosError('Session changed before request', 'ERR_SESSION_CHANGED', config))
  }
  if (typeof window !== 'undefined') {
    if (isNativeApp() && !getServerBaseUrl()) {
      const err = new AxiosError('No server configured', 'ERR_NO_SERVER', config)
      return Promise.reject(err)
    }
    config.baseURL = config.expectedSession?.baseURL ?? getApiUrl()
    const token = config.expectedSession?.token ?? localStorage.getItem('token')
    if (token && !config.headers.Authorization) {
      config.headers.Authorization = `Bearer ${token}`
    }
    const deviceId = getDeviceId()
    if (deviceId) {
      config.headers['X-Matinee-Device'] = deviceId
    }
  }
  return config
})

api.interceptors.response.use(
  (response) => response,
  async (error) => {
    if (error.response?.status === 401 && !authRedirectSuppressed) {
      const url = String(error.config?.url ?? '')
      const isAuthEndpoint = url.includes('/auth/')
      const skipRedirect = Boolean((error.config as { skipAuthRedirect?: boolean } | undefined)?.skipAuthRedirect)
      if (!isAuthEndpoint && !skipRedirect) {
        const original = error.config as (AxiosRequestConfig & { _retry?: boolean }) | undefined
        if (original?.expectedSession && original.expectedSession.scope !== getSessionScope()) return Promise.reject(error)
        if (original && !original._retry && getRefreshToken()) {
          original._retry = true
          const sentToken = original.headers?.Authorization
          const replaced = sentToken && sentToken !== `Bearer ${getAuthToken()}` && !isAuthTokenExpired()
          if (replaced || await refreshSession()) {
            if (original.expectedSession) {
              if (original.expectedSession.scope !== getSessionScope()) return Promise.reject(error)
              original.expectedSession = { ...original.expectedSession, token: getAuthToken()! }
            }
            original.headers = { ...(original.headers || {}), Authorization: `Bearer ${getAuthToken()}` }
            return api.request(original)
          }
        }
        if (error.config?.headers?.Authorization === `Bearer ${getAuthToken()}`) expireSession()
      }
    }
    return Promise.reject(error)
  }
)

// Safari before 15.4 has no structuredClone, and a JSON round trip copies a response body exactly
function cloneResponseData<T>(data: T): T {
  if (typeof structuredClone === 'function') return structuredClone(data)
  return data === undefined ? data : JSON.parse(JSON.stringify(data))
}

const makeRequest = async (config: AxiosRequestConfig): Promise<any> => {
  if (config.signal?.aborted) throw new axios.CanceledError('Request aborted')
  const method = config.method?.toUpperCase()
  const scope = JSON.stringify([getApiUrl(), getAuthToken(), config.headers])
  const requestKey = `${method}_${config.url}_${JSON.stringify(config.params || {})}_${JSON.stringify(config.data || {})}_${scope}`
  const generation = cacheGeneration

  const ttl = method === 'GET' && !config.noCache ? hotTtl(config.url) : undefined
  if (ttl) {
    const hit = responseCache.get(requestKey)
    if (hit && Date.now() < hit.expires) {
      return { data: cloneResponseData(hit.data), status: 200, statusText: 'OK', headers: hit.headers, config }
    }
  }

  // Only a GET may be shared, two identical POSTs such as two stream sessions must both reach the server
  const shareInFlight = method === 'GET' && !config.noCache && !config.signal
  if (shareInFlight) {
    const cached = requestCache.get(requestKey)
    if (cached && Date.now() - cached.timestamp < CACHE_TTL) {
      return cached.promise
    }
  }

  const requestPromise = api.request(config)
    .then((response) => {
      if (ttl && generation === cacheGeneration) {
        responseCache.set(requestKey, {
          path: requestPath(config.url),
          data: cloneResponseData(response.data),
          headers: response.headers,
          expires: Date.now() + ttl,
        })
        ensureCacheSweep()
      } else if (method === 'POST' || method === 'PUT' || method === 'PATCH' || method === 'DELETE') {
        for (const prefix of mutationPurgePrefixes(config.url)) invalidateApiCache(prefix)
      }
      setTimeout(() => {
        if (requestCache.get(requestKey)?.promise === requestPromise) requestCache.delete(requestKey)
      }, CACHE_TTL)
      return response
    })
    .catch((error) => {
      if (requestCache.get(requestKey)?.promise === requestPromise) requestCache.delete(requestKey)
      throw error
    })

  if (shareInFlight) {
    requestCache.set(requestKey, {
      promise: requestPromise,
      timestamp: Date.now(),
    })
    ensureCacheSweep()
  }

  return requestPromise
}

api.get = function(url: string, config?: AxiosRequestConfig) {
  return makeRequest({ ...config, method: 'GET', url })
}

api.post = function(url: string, data?: any, config?: AxiosRequestConfig) {
  return makeRequest({ ...config, method: 'POST', url, data })
}

api.put = function(url: string, data?: any, config?: AxiosRequestConfig) {
  return makeRequest({ ...config, method: 'PUT', url, data })
}

api.patch = function(url: string, data?: any, config?: AxiosRequestConfig) {
  return makeRequest({ ...config, method: 'PATCH', url, data })
}

api.delete = function(url: string, config?: AxiosRequestConfig) {
  return makeRequest({ ...config, method: 'DELETE', url })
}

function totalCountHeader(headers: unknown): number | null {
  const bag = headers as { get?: (name: string) => unknown } & Record<string, unknown> | undefined
  const raw = typeof bag?.get === 'function' ? bag.get('x-total-count') : bag?.['x-total-count']
  const total = Number(raw)
  return raw != null && raw !== '' && Number.isFinite(total) && total >= 0 ? total : null
}

// The server caps every listing at 500 rows and reports the whole size in X-Total-Count, and a short page ends a walk without it
export async function fetchAllPages<T>(path: string, params: Record<string, unknown> = {}): Promise<T[]> {
  const limit = 500
  const all: T[] = []
  let total: number | null = null
  for (let page = 1; ; page++) {
    const { data, headers } = await api.get(path, { params: { ...params, page, limit } })
    const rows: T[] = Array.isArray(data) ? data : []
    all.push(...rows)
    if (rows.length === 0) return all
    if (total == null) total = totalCountHeader(headers)
    if (total == null ? rows.length < limit : all.length >= total) return all
  }
}
