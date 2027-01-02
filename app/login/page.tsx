// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Login page, which also creates the first admin account and redeems a ticket from a redirect provider
'use client'

import { Suspense, useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { getServerBaseUrl, isNativeApp } from '@/lib/runtimeConfig'
import { useRouter, useSearchParams } from 'next/navigation'
import { Field, PageTitle } from '@/components/ui/Typography'
import { Input } from '@/components/ui/Input'
import { Button } from '@/components/ui/Button'
import { Alert } from '@/components/ui/Alert'
import { CheckboxField } from '@/components/ui/CheckboxField'
import { useAuth } from '@/contexts/AuthContext'
import { useBrand } from '@/contexts/BrandContext'
import { useTranslation } from '@/lib/i18n'
import { AuthCard, AuthFooter, AuthFrame, AuthLogo } from '@/components/layout/AuthFrame'
import { apiErrorCode, getApiErrorMessage } from '@/lib/apiError'
import { usePageTitle } from '@/lib/usePageTitle'
import { authReturnPath, loginPath, rememberAuthReturn } from '@/lib/authRedirect'

function LoginForm() {
  const {
    login,
    loginWithTicket,
    register,
    needsSetup,
    allowSelfRegistration,
    passwordResetAvailable,
    sso,
    loading: authLoading,
  } = useAuth()
  // Only the app shell can change its server, and window is not readable during prerender
  const [server, setServer] = useState<string | null>(null)
  const [native, setNative] = useState(false)
  const { displayName } = useBrand()
  const { t } = useTranslation()
  usePageTitle(t(needsSetup ? 'login.createAdminTitle' : 'login.title'))
  const searchParams = useSearchParams()
  useEffect(() => {
    if (!isNativeApp()) return
    setNative(true)
    setServer(getServerBaseUrl())
  }, [])

  const [username, setUsername] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [totpCode, setTotpCode] = useState('')
  const [twoFARequired, setTwoFARequired] = useState(false)
  const [localAccount, setLocalAccount] = useState(false)
  // Ticket from a redirect provider, which stands in for the credentials until it is spent or refused
  const [ticket, setTicket] = useState<string | null>(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const formRef = useRef<HTMLFormElement>(null)
  const router = useRouter()
  const ticketRef = useRef<string | null>(null)

  useEffect(() => {
    const incoming = searchParams.get('sso_ticket')
    const failure = searchParams.get('sso_error')
    if (!incoming && !failure) return
    const destination = authReturnPath(searchParams.toString())
    router.replace(loginPath(destination))
    if (failure) {
      setError(t('login.ssoError'))
      return
    }
    if (!incoming || ticketRef.current === incoming) return
    ticketRef.current = incoming
    setLoading(true)
    loginWithTicket(incoming)
      .then((result) => {
        if (result.twoFactorRequired) {
          setTicket(incoming)
          setTwoFARequired(true)
          return
        }
        router.replace(destination)
      })
      .catch((err) => setError(getApiErrorMessage(err, t('login.ssoError'), t)))
      .finally(() => setLoading(false))
  }, [searchParams, loginWithTicket, router, t])

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (loading) return
    const destination = authReturnPath(searchParams.toString())
    setError('')
    setLoading(true)

    try {
      if (needsSetup) {
        if (!email) {
          setError(t('login.emailRequired'))
          setLoading(false)
          return
        }
        await register(username, email, password)
      } else {
        const code = twoFARequired ? totpCode.trim() : undefined
        const result = ticket ? await loginWithTicket(ticket, code) : await login(username, password, code, localAccount)
        if (result.twoFactorRequired) {
          setTwoFARequired(true)
          setLoading(false)
          return
        }
      }
      router.replace(destination)
    } catch (err: any) {
      if (ticket && apiErrorCode(err) === 'errors.ssoTicketInvalid') {
        setTicket(null)
        setTwoFARequired(false)
        setTotpCode('')
      }
      setError(getApiErrorMessage(err, t('login.genericError'), t))
    } finally {
      setLoading(false)
    }
  }

  const handleFormKeyDown = (e: React.KeyboardEvent<HTMLFormElement>) => {
    if (e.key === 'Enter' && !e.shiftKey && !loading) {
      e.preventDefault()
      // Clicking the button runs the same validation as requestSubmit, which iOS 15 lacks
      formRef.current?.querySelector<HTMLButtonElement>('button[type="submit"]')?.click()
    }
  }

  const passwordProvider = !needsSetup ? sso.password : null
  const redirectProviders = !needsSetup ? sso.redirect : []
  const directoryLogin = Boolean(passwordProvider) && !localAccount

  return (
    <AuthCard>
      <AuthLogo />

      <PageTitle className={needsSetup ? 'mb-2 text-center' : 'mb-8 text-center'}>
        {needsSetup ? t('login.createAdminTitle') : t('login.title')}
      </PageTitle>
      {needsSetup && <p className="body-secondary text-center mb-8">{t('login.setupSubtitle', { name: displayName })}</p>}

      {error && (
        <Alert tone="danger" className="mb-4">{error}</Alert>
      )}

      <form ref={formRef} onSubmit={handleSubmit} onKeyDown={handleFormKeyDown} className="space-y-4">
        {!ticket && (
          <>
            <Field label={needsSetup || directoryLogin ? t('common.username') : t('login.identifier')}>
              <Input
                type="text"
                name="username"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                required
                autoComplete="username"
              />
            </Field>

            {needsSetup && (
              <Field label={t('common.email')}>
                <Input
                  type="email"
                  name="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                  autoComplete="email"
                />
              </Field>
            )}

            <Field
              label={
                !authLoading && !needsSetup && passwordResetAvailable ? (
                  <span className="flex items-baseline justify-between gap-3">
                    {t('common.password')}
                    <Link href="/reset-password" className="text-sm font-normal text-primary-300 hover:text-primary-200">
                      {t('login.forgotPassword')}
                    </Link>
                  </span>
                ) : (
                  t('common.password')
                )
              }
            >
              <Input
                type="password"
                name="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                minLength={needsSetup ? 8 : undefined}
                autoComplete={needsSetup ? 'new-password' : 'current-password'}
              />
            </Field>

            {passwordProvider && (
              <CheckboxField
                variant="row"
                label={t('login.localAccount')}
                description={t('login.localAccountHint', { name: passwordProvider.name })}
                checked={localAccount}
                onChange={(e) => setLocalAccount(e.target.checked)}
              />
            )}
          </>
        )}

        {twoFARequired && (
          <Field label={t('login.authCode')} hint={t('login.authCodeHint')}>
            <Input
              type="text"
              name="code"
              value={totpCode}
              onChange={(e) => setTotpCode(e.target.value)}
              required
              autoFocus
              inputMode="numeric"
              autoComplete="one-time-code"
              placeholder="123456"
              className="tracking-widest"
            />
          </Field>
        )}

        <Button type="submit" variant="primary" fullWidth disabled={loading}>
          {loading ? t('login.pleaseWait') : needsSetup ? t('login.createAdmin') : t('login.submit')}
        </Button>
      </form>

      {!authLoading && !ticket && native && redirectProviders.length > 0 && (
        <p className="caption text-center mt-4">{t('login.ssoBrowserOnly')}</p>
      )}

      {!authLoading && !ticket && !native && redirectProviders.length > 0 && (
        <div className="mt-4 space-y-2">
          <p className="caption text-center">{t('login.or')}</p>
          {redirectProviders.map((provider) => (
            <Button
              key={provider.plugin_id}
              variant="secondary"
              fullWidth
              disabled={loading}
              onClick={() => {
                if (provider.start_url) {
                  rememberAuthReturn(authReturnPath(searchParams.toString()))
                  window.location.href = provider.start_url
                }
              }}
            >
              {t('login.ssoWith', { name: provider.name })}
            </Button>
          ))}
        </div>
      )}

      {((!authLoading && !needsSetup && allowSelfRegistration) || server) && (
        <AuthFooter>
          {!authLoading && !needsSetup && allowSelfRegistration && (
            <p className="body-secondary">
              {t('login.noAccountPrompt')}{' '}
              <Link href="/register" className="font-medium text-primary-300 hover:text-primary-200">
                {t('login.registerLink')}
              </Link>
            </p>
          )}
          {server && (
            <div>
              <p className="caption break-all">{server}</p>
              <Link href="/connect" className="text-primary-300 hover:text-primary-200 text-sm">
                {t('login.changeServer')}
              </Link>
            </div>
          )}
        </AuthFooter>
      )}
    </AuthCard>
  )
}

export default function LoginPage() {
  return (
    <AuthFrame>
      <Suspense fallback={null}>
        <LoginForm />
      </Suspense>
    </AuthFrame>
  )
}
