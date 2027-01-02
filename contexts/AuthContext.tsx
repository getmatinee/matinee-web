// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Session state, login/logout, first-run status and native device-token handling
'use client'

import { createContext, useContext, useState, useEffect, useMemo, useCallback, useRef, ReactNode } from 'react'
import { AxiosError } from 'axios'
import { api, getSessionScope, clearAssetToken, ensureAssetToken, invalidateApiCache, revokeSession, revokeCredentials, getApiUrl, type TokenRefreshedDetail } from '@/lib/api'
import { apiErrorStatus, getApiErrorMessage, isServerRefusal } from '@/lib/apiError'
import { sessionRestoreOutcome } from '@/lib/sessionRestore'
import { reloadAfterWait, resolveBootStatus, statusRetryDelayMs } from '@/lib/bootStatus'
import { isNativeApp } from '@/lib/runtimeConfig'
import { currentDeviceIdentity, registerDeviceIdentity } from '@/lib/deviceIdentity'
import { rememberAccountKids, storedAccountKids } from '@/lib/kidsMode'
import { resetTrackMemberships } from '@/lib/trackMembershipStore'

interface User {
  id: string
  username: string
  email: string
  is_admin: boolean
}

interface AccountState {
  kidsProfileEnabled: boolean
  kidsModeActive: boolean
}

interface SSOProvider {
  plugin_id: string
  name: string
  start_url?: string
}

export interface SSOStatus {
  active: boolean
  password: SSOProvider | null
  redirect: SSOProvider[]
}

const NO_SSO: SSOStatus = { active: false, password: null, redirect: [] }

export interface ServerWait {
  attempt: number
  status: number | null
  message: string | null
}

type LoginResult = { twoFactorRequired?: boolean }

interface AuthContextType {
  user: User | null
  token: string | null
  login: (username: string, password: string, totpCode?: string, local?: boolean) => Promise<LoginResult>
  loginWithTicket: (ticket: string, totpCode?: string) => Promise<LoginResult>
  register: (username: string, email: string, password: string) => Promise<void>
  completeRegistration: (body: { session_id: string; first_name: string; last_name: string; password: string }) => Promise<void>
  logout: () => void
  loading: boolean
  needsSetup: boolean
  serverWait: ServerWait | null
  retryServer: () => void
  serverTheme: string
  allowSelfRegistration: boolean
  passwordResetAvailable: boolean
  requireRegistrationSecret: boolean
  sso: SSOStatus
  refreshStatus: () => Promise<void>
  account: AccountState
  avatarUrl: string | null
  refreshAccount: () => Promise<void>
}

const AuthContext = createContext<AuthContextType | undefined>(undefined)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null)
  const [loading, setLoading] = useState(true)
  const [needsSetup, setNeedsSetup] = useState(false)
  const [serverWait, setServerWait] = useState<ServerWait | null>(null)
  const [serverTheme, setServerTheme] = useState('')
  const [allowSelfRegistration, setAllowSelfRegistration] = useState(false)
  const [passwordResetAvailable, setPasswordResetAvailable] = useState(false)
  const [requireRegistrationSecret, setRequireRegistrationSecret] = useState(true)
  const [sso, setSso] = useState<SSOStatus>(NO_SSO)
  const [token, setToken] = useState<string | null>(null)
  const [account, setAccount] = useState<AccountState>({
    kidsProfileEnabled: false,
    kidsModeActive: false,
  })
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null)

  const authenticationAttempt = useRef(0)
  const lastStatusFailure = useRef<{ status: number | null; message: string | null }>({ status: null, message: null })
  const retryKick = useRef<(() => void) | null>(null)
  const clearSession = useCallback(() => {
    authenticationAttempt.current++
    invalidateApiCache('')
    resetTrackMemberships(false)
    clearAssetToken()
    localStorage.removeItem('token')
    localStorage.removeItem('refresh_token')
    localStorage.removeItem('user')
    setUser(null)
    setToken(null)
    setAccount({ kidsProfileEnabled: false, kidsModeActive: false })
    setAvatarUrl(null)
  }, [])

  const applyAccountData = useCallback((data: any, scope: string | null) => {
    const next = {
      kidsProfileEnabled: Boolean(data?.kids_profile_enabled),
      kidsModeActive: Boolean(data?.kids_mode_active),
    }
    setAccount(next)
    setAvatarUrl(typeof data?.avatar_url === 'string' ? data.avatar_url : null)
    if (scope) rememberAccountKids(scope, next, data)
  }, [])

  const refreshAccount = useCallback(async () => {
    const scope = getSessionScope()
    try {
      const { data } = await api.get('/me/account')
      if (scope && scope === getSessionScope()) applyAccountData(data, scope)
    } catch {
    }
  }, [applyAccountData])

  const refreshStatus = useCallback(async () => {
    try {
      const { data } = await api.get('/auth/status')
      setNeedsSetup(Boolean(data?.needs_setup))
      setServerTheme(typeof data?.default_theme === 'string' ? data.default_theme : '')
      setAllowSelfRegistration(Boolean(data?.allow_self_registration))
      setPasswordResetAvailable(Boolean(data?.password_reset_available))
      setRequireRegistrationSecret(data?.require_registration_secret !== false)
      setSso({
        active: Boolean(data?.sso?.active),
        password: data?.sso?.password ?? null,
        redirect: Array.isArray(data?.sso?.redirect) ? data.sso.redirect : [],
      })
      return data
    } catch (err) {
      lastStatusFailure.current = { status: apiErrorStatus(err) ?? null, message: getApiErrorMessage(err, '') || null }
      return null
    }
  }, [])

  const retryServer = useCallback(() => {
    retryKick.current?.()
  }, [])

  useEffect(() => {
    let cancelled = false
    const waitForRetry = (ms: number) =>
      new Promise<void>((resolve) => {
        const done = () => {
          clearTimeout(timer)
          retryKick.current = null
          resolve()
        }
        const timer = setTimeout(done, ms)
        retryKick.current = done
      })

    const init = async () => {
      setLoading(true)

      // Every page needs these two, and asking along with the status saves a slow connection two waits in a row
      if (localStorage.getItem('user') && localStorage.getItem('token')) {
        for (const path of ['/me/account', '/libraries']) void api.get(path).catch(() => {})
      }
      let status = await refreshStatus()
      let attempt = 0
      // The browser has nothing to show without the server, so it keeps asking until an answer comes
      while (!cancelled && resolveBootStatus(status, isNativeApp()).kind === 'wait') {
        attempt++
        setServerWait({ attempt, ...lastStatusFailure.current })
        await waitForRetry(statusRetryDelayMs(attempt))
        if (cancelled) return
        status = await refreshStatus()
      }
      if (cancelled) return
      if (reloadAfterWait(attempt, isNativeApp())) {
        window.location.reload()
        return
      }
      setServerWait(null)

      const boot = resolveBootStatus(status, isNativeApp())
      const setupNeeded = boot.kind === 'ready' && boot.needsSetup

      if (setupNeeded) {
        clearSession()
      } else {
        const storedUser = localStorage.getItem('user')
        const storedToken = localStorage.getItem('token')
        const scope = getSessionScope()
        if (storedUser && storedToken) {
          let account: { data: unknown } | null = null
          let failure: { status: number | null; fromServer: boolean } | null = null
          try {
            account = await api.get('/me/account')
          } catch (err) {
            failure = { status: apiErrorStatus(err) ?? null, fromServer: isServerRefusal(err) }
          }
          if (cancelled) return
          const outcome = sessionRestoreOutcome(scope, getSessionScope(), Boolean(localStorage.getItem('token')), failure)
          if (outcome === 'clear') {
            clearSession()
          } else if (outcome === 'restore') {
            try {
              setUser(JSON.parse(localStorage.getItem('user')!) as User)
              setToken(localStorage.getItem('token') ?? storedToken)
              // Offline the account cannot be fetched, and kids mode must not lapse until the server says so
              if (account) applyAccountData(account.data, scope)
              else setAccount(storedAccountKids(scope))
            } catch { clearSession() }
          }
        }
      }

      if (!cancelled) {
        setLoading(false)
      }
    }

    init()

    return () => {
      cancelled = true
      retryKick.current?.()
    }
  }, [refreshStatus, clearSession, applyAccountData])

  // An app that was already signed in never pairs again, so an update reaches the registry here
  useEffect(() => {
    if (token && isNativeApp()) void registerDeviceIdentity()
  }, [token])

  useEffect(() => {
    const onSessionExpired = () => clearSession()
    window.addEventListener('matinee:session-expired', onSessionExpired)
    return () => window.removeEventListener('matinee:session-expired', onSessionExpired)
  }, [clearSession])

  useEffect(() => {
    const onTokenRefreshed = (event: Event) => {
      const refreshed = (event as CustomEvent<TokenRefreshedDetail>).detail
      if (!refreshed?.token) return
      setToken(refreshed.token)
      if (refreshed.user) setUser(refreshed.user as User)
    }
    window.addEventListener('matinee:token-refreshed', onTokenRefreshed)
    return () => window.removeEventListener('matinee:token-refreshed', onTokenRefreshed)
  }, [])

  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (event.key !== null && event.key !== 'token' && event.key !== 'user') return
      const storedUser = localStorage.getItem('user')
      const storedToken = localStorage.getItem('token')
      if (event.key === null || event.key === 'user' || !storedToken) {
        invalidateApiCache('')
        resetTrackMemberships(Boolean(storedUser && storedToken))
        clearAssetToken()
      }
      try {
        setUser(storedUser && storedToken ? JSON.parse(storedUser) as User : null)
        setToken(storedUser && storedToken ? storedToken : null)
      } catch {
        setUser(null)
        setToken(null)
      }
      if (storedUser && storedToken) void refreshAccount()
      else {
        setAccount({ kidsProfileEnabled: false, kidsModeActive: false })
        setAvatarUrl(null)
      }
    }
    window.addEventListener('storage', onStorage)
    return () => window.removeEventListener('storage', onStorage)
  }, [refreshAccount])

  const authenticate = useCallback(async (path: string, body: Record<string, unknown>): Promise<LoginResult> => {
    const attempt = ++authenticationAttempt.current
    const expectedSession = { scope: getSessionScope(), token: '', baseURL: getApiUrl() }
    const { data } = await api.post(path, body, { expectedSession, skipAuthRedirect: true })
    const { token: newToken, user: newUser, two_factor_required: twoFactorRequired, refresh_token: refreshToken } = data
    let sessionToken: string = typeof newToken === 'string' ? newToken : ''
    const requireCurrent = () => {
      if (attempt === authenticationAttempt.current && expectedSession.baseURL === getApiUrl() && expectedSession.scope === getSessionScope()) return
      void revokeCredentials(expectedSession.baseURL, refreshToken ?? null, sessionToken || null).catch(() => {})
      throw new AxiosError('Sign-in session changed', 'ERR_SESSION_CHANGED')
    }
    requireCurrent()
    if (twoFactorRequired && !newToken) return { twoFactorRequired: true }
    if (!sessionToken || !newUser?.id) throw new Error('Could not establish the sign-in session')

    let sessionRefresh: string | null = refreshToken || null
    if (isNativeApp()) {
      try {
        const identity = await currentDeviceIdentity()
        requireCurrent()
        const deviceResponse = await api.post(
          '/me/devices',
          { ...identity, name: identity.name || identity.model || 'Matinee' },
          { expectedSession: { ...expectedSession, token: newToken }, skipAuthRedirect: true },
        )
        if (typeof deviceResponse.data?.token === 'string' && deviceResponse.data.token.startsWith('mtk_')) {
          sessionToken = deviceResponse.data.token
        }
      } catch {
      }
    }
    requireCurrent()
    if (sessionToken.startsWith('mtk_')) {
      void revokeCredentials(expectedSession.baseURL, sessionRefresh, newToken).catch(() => {})
      sessionRefresh = null
    }
    localStorage.setItem('token', sessionToken)
    if (sessionRefresh) localStorage.setItem('refresh_token', sessionRefresh)
    else localStorage.removeItem('refresh_token')
    localStorage.setItem('user', JSON.stringify(newUser))
    void ensureAssetToken()
    resetTrackMemberships(true)
    setUser(newUser)
    setToken(sessionToken)
    setNeedsSetup(false)
    refreshAccount()
    return {}
  }, [refreshAccount])

  const login = useCallback((username: string, password: string, totpCode?: string, local?: boolean) => {
    return authenticate('/auth/login', { username, password, totp_code: totpCode || '', local: Boolean(local) })
  }, [authenticate])

  const loginWithTicket = useCallback((ticket: string, totpCode?: string) => {
    return authenticate('/auth/sso/exchange', { ticket, totp_code: totpCode || '' })
  }, [authenticate])

  const register = useCallback(async (username: string, email: string, password: string) => {
    await authenticate('/auth/register', { username, email, password })
  }, [authenticate])

  const completeRegistration = useCallback(async (body: { session_id: string; first_name: string; last_name: string; password: string }) => {
    await authenticate('/auth/registration/complete', body)
  }, [authenticate])

  const logout = useCallback(() => {
    revokeSession()
    clearSession()
  }, [clearSession])

  const refreshStatusOnly = useCallback(async () => {
    await refreshStatus()
  }, [refreshStatus])

  const contextValue: AuthContextType = useMemo(
    () => ({
      user,
      token,
      login,
      loginWithTicket,
      register,
      completeRegistration,
      logout,
      loading,
      needsSetup,
      serverWait,
      retryServer,
      serverTheme,
      allowSelfRegistration,
      passwordResetAvailable,
      requireRegistrationSecret,
      sso,
      refreshStatus: refreshStatusOnly,
      account,
      avatarUrl,
      refreshAccount,
    }),
    [
      user,
      token,
      login,
      loginWithTicket,
      register,
      completeRegistration,
      logout,
      loading,
      needsSetup,
      serverWait,
      retryServer,
      serverTheme,
      allowSelfRegistration,
      passwordResetAvailable,
      requireRegistrationSecret,
      sso,
      refreshStatusOnly,
      account,
      avatarUrl,
      refreshAccount,
    ],
  )

  return <AuthContext.Provider value={contextValue}>{children}</AuthContext.Provider>
}

export function useAuth() {
  const context = useContext(AuthContext)
  if (context === undefined) {
    throw new Error('useAuth must be used within an AuthProvider')
  }
  return context
}
