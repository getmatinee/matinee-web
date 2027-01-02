// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Password reset by email. Without a token the page sends the link, with one it sets the new password

'use client'

import { Suspense, useState } from 'react'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { Field, PageTitle } from '@/components/ui/Typography'
import { Input } from '@/components/ui/Input'
import { Button } from '@/components/ui/Button'
import { Alert } from '@/components/ui/Alert'
import { api } from '@/lib/api'
import { apiErrorCode, getApiErrorMessage } from '@/lib/apiError'
import { usePageTitle } from '@/lib/usePageTitle'
import { useTranslation } from '@/lib/i18n'
import { AuthCard, AuthFrame, AuthLogo } from '@/components/layout/AuthFrame'

function ResetForm() {
  const { t } = useTranslation()
  usePageTitle(t('reset.title'))
  const linkToken = useSearchParams().get('token') ?? ''
  const [linkRefused, setLinkRefused] = useState(false)
  const token = linkRefused ? '' : linkToken
  const [identifier, setIdentifier] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [error, setError] = useState('')
  const [done, setDone] = useState(false)
  const [loading, setLoading] = useState(false)

  const request = async (e: React.FormEvent) => {
    e.preventDefault()
    setError('')
    setLoading(true)
    try {
      await api.post('/auth/password-reset', { identifier }, { skipAuthRedirect: true })
      setDone(true)
    } catch (err) {
      setError(getApiErrorMessage(err, t('reset.error'), t))
    } finally {
      setLoading(false)
    }
  }

  const complete = async (e: React.FormEvent) => {
    e.preventDefault()
    setError('')
    if (password !== confirmPassword) {
      setError(t('toast.passwordMismatch'))
      return
    }
    setLoading(true)
    try {
      await api.post('/auth/password-reset/complete', { token, password }, { skipAuthRedirect: true })
      setDone(true)
    } catch (err) {
      if (apiErrorCode(err) === 'errors.resetLinkInvalid') setLinkRefused(true)
      setError(getApiErrorMessage(err, t('reset.error'), t))
    } finally {
      setLoading(false)
    }
  }

  return (
    <AuthCard>
      <AuthLogo />
      <PageTitle className="mb-2 text-center">{t('reset.title')}</PageTitle>
      {!done && (
        <p className="body-secondary text-center mb-8">{t(token ? 'reset.setHint' : 'reset.requestHint')}</p>
      )}

      {error && (
        <Alert tone="danger" className="mb-4">
          {error}
        </Alert>
      )}

      {done ? (
        <Alert tone="success" className="mb-4">{t(token ? 'reset.done' : 'reset.sent')}</Alert>
      ) : token ? (
        <form onSubmit={complete} className="space-y-4">
          <Field label={t('userSettings.newPassword')}>
            <Input
              type="password"
              name="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              minLength={8}
              autoComplete="new-password"
            />
          </Field>
          <Field label={t('userSettings.confirmPassword')}>
            <Input
              type="password"
              name="confirmPassword"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              required
              minLength={8}
              autoComplete="new-password"
            />
          </Field>
          <Button type="submit" variant="primary" fullWidth disabled={loading}>
            {loading ? t('common.loading') : t('reset.submit')}
          </Button>
        </form>
      ) : (
        <form onSubmit={request} className="space-y-4">
          <Field label={t('login.identifier')}>
            <Input
              name="username"
              value={identifier}
              onChange={(e) => setIdentifier(e.target.value)}
              required
              autoComplete="username"
            />
          </Field>
          <Button type="submit" variant="primary" fullWidth disabled={loading}>
            {loading ? t('common.loading') : t('reset.send')}
          </Button>
        </form>
      )}

      <div className="mt-6 text-center">
        <Link href="/login" className="text-primary-300 hover:text-primary-200 text-sm">
          {t('register.backToLogin')}
        </Link>
      </div>
    </AuthCard>
  )
}

export default function ResetPasswordPage() {
  return (
    <AuthFrame>
      <Suspense fallback={null}>
        <ResetForm />
      </Suspense>
    </AuthFrame>
  )
}
