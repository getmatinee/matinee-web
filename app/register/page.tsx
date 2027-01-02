// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Self-registration, from the invite secret over email verification to the profile step

'use client'

import { useEffect, useState, Suspense } from 'react'
import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import { Field, PageTitle } from '@/components/ui/Typography'
import { Input } from '@/components/ui/Input'
import { Button } from '@/components/ui/Button'
import { Alert } from '@/components/ui/Alert'
import { api } from '@/lib/api'
import { getApiErrorMessage } from '@/lib/apiError'
import { usePageTitle } from '@/lib/usePageTitle'
import { useAuth } from '@/contexts/AuthContext'
import { useTranslation } from '@/lib/i18n'
import { cn } from '@/lib/cn'
import { AuthCard, AuthFooter, AuthFrame, AuthLogo } from '@/components/layout/AuthFrame'

type Step = 'secret' | 'email' | 'verify' | 'profile'

function RegisterForm() {
  const { allowSelfRegistration, requireRegistrationSecret, needsSetup, completeRegistration } = useAuth()
  const { t, locale } = useTranslation()
  usePageTitle(t('register.title'))
  const router = useRouter()
  const searchParams = useSearchParams()

  const [step, setStep] = useState<Step>('secret')
  const [sessionId, setSessionId] = useState('')
  const [secret, setSecret] = useState('')
  const [email, setEmail] = useState('')
  const [pin, setPin] = useState('')
  const [firstName, setFirstName] = useState('')
  const [lastName, setLastName] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [refusedLink, setRefusedLink] = useState(() => searchParams.get('error'))
  const [loading, setLoading] = useState(false)

  useEffect(() => {
    // Full page load of /login resolves to index.html in the native shell and freezes on hydration
    if (needsSetup) {
      router.replace('/login')
      return
    }
    if (!allowSelfRegistration) {
      router.replace('/login')
      return
    }
    const session = searchParams.get('session')
    const verified = searchParams.get('verified')
    if (session) setSessionId(session)
    if (verified === '1' && session) {
      setStep('profile')
    } else if (!requireRegistrationSecret) {
      setStep('email')
    }
  }, [needsSetup, allowSelfRegistration, requireRegistrationSecret, searchParams, router])

  const handleSecret = async (e: React.FormEvent) => {
    e.preventDefault()
    setError('')
    setRefusedLink(null)
    setLoading(true)
    try {
      const { data } = await api.post('/auth/registration/validate-secret', { secret })
      setSessionId(data.session_id)
      setStep('email')
    } catch (err: any) {
      setError(getApiErrorMessage(err, t('register.error'), t))
    } finally {
      setLoading(false)
    }
  }

  const handleEmail = async (e: React.FormEvent) => {
    e.preventDefault()
    setError('')
    setRefusedLink(null)
    setLoading(true)
    try {
      const { data } = await api.post('/auth/registration/start', {
        session_id: sessionId || undefined,
        email,
        language: locale,
      })
      setSessionId(data.session_id)
      setStep('verify')
    } catch (err: any) {
      setError(getApiErrorMessage(err, t('register.error'), t))
    } finally {
      setLoading(false)
    }
  }

  const handleVerify = async (e: React.FormEvent) => {
    e.preventDefault()
    setError('')
    setLoading(true)
    try {
      await api.post('/auth/registration/verify-pin', { session_id: sessionId, pin })
      setStep('profile')
    } catch (err: any) {
      setError(getApiErrorMessage(err, t('register.error'), t))
    } finally {
      setLoading(false)
    }
  }

  const handleComplete = async (e: React.FormEvent) => {
    e.preventDefault()
    setError('')
    setLoading(true)
    try {
      await completeRegistration({
        session_id: sessionId,
        first_name: firstName,
        last_name: lastName,
        password,
      })
      // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- initialize account providers from the newly issued credentials
      window.location.href = '/'
    } catch (err: any) {
      setError(getApiErrorMessage(err, t('register.error'), t))
    } finally {
      setLoading(false)
    }
  }

  if (!allowSelfRegistration) return null

  const steps: Step[] = requireRegistrationSecret ? ['secret', 'email', 'verify', 'profile'] : ['email', 'verify', 'profile']
  const notice = error || (refusedLink && t(refusedLink === 'too_many_attempts' ? 'errors.tooManyAttempts' : 'errors.resetLinkInvalid'))
  const stepIndex = Math.max(0, steps.indexOf(step))

  return (
    <AuthCard>
      <AuthLogo />
      <PageTitle className="mb-2 text-center">{t('register.title')}</PageTitle>
      <p className="body-secondary text-center mb-4">{t(`register.step.${step}`)}</p>
      <p className="sr-only">{t('register.stepOf', { current: String(stepIndex + 1), total: String(steps.length) })}</p>
      <div className="flex justify-center gap-1.5 mb-6" aria-hidden>
        {steps.map((name, index) => (
          <span key={name} className={cn('h-1.5 w-6 rounded-full', index <= stepIndex ? 'bg-primary-500' : 'bg-fill-2')} />
        ))}
      </div>

      {notice && (
        <Alert tone="danger" className="mb-4">
          {notice}
        </Alert>
      )}

      {step === 'secret' && (
        <form onSubmit={handleSecret} className="space-y-4">
          <Field label={t('register.secret')}>
            <Input type="password" value={secret} onChange={(e) => setSecret(e.target.value)} required />
          </Field>
          <Button type="submit" variant="primary" fullWidth disabled={loading}>
            {loading ? t('common.loading') : t('register.continue')}
          </Button>
        </form>
      )}

      {step === 'email' && (
        <form onSubmit={handleEmail} className="space-y-4">
          <Field label={t('common.email')}>
            <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoComplete="email" />
          </Field>
          <Button type="submit" variant="primary" fullWidth disabled={loading}>
            {loading ? t('common.loading') : t('register.sendVerification')}
          </Button>
        </form>
      )}

      {step === 'verify' && (
        <form onSubmit={handleVerify} className="space-y-4">
          <Field label={t('common.pin')} hint={t('register.verifyHint')}>
            <Input
              type="text"
              inputMode="numeric"
              maxLength={6}
              value={pin}
              onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))}
              placeholder="000000"
              required
              autoComplete="one-time-code"
              className="tracking-widest text-center text-lg"
            />
          </Field>
          <Button type="submit" variant="primary" fullWidth disabled={loading}>
            {loading ? t('common.loading') : t('register.verify')}
          </Button>
        </form>
      )}

      {step === 'profile' && (
        <form onSubmit={handleComplete} className="space-y-4">
          <Field label={t('userSettings.firstName')}>
            <Input value={firstName} onChange={(e) => setFirstName(e.target.value)} required autoComplete="given-name" />
          </Field>
          <Field label={t('userSettings.lastName')}>
            <Input value={lastName} onChange={(e) => setLastName(e.target.value)} required autoComplete="family-name" />
          </Field>
          <Field label={t('userSettings.newPassword')}>
            <Input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              minLength={8}
              autoComplete="new-password"
            />
          </Field>

          <Button type="submit" variant="primary" fullWidth disabled={loading}>
            {loading ? t('common.loading') : t('register.complete')}
          </Button>
        </form>
      )}

      <AuthFooter>
        <Link href="/login" className="text-primary-300 hover:text-primary-200 text-sm">
          {t('register.backToLogin')}
        </Link>
      </AuthFooter>
    </AuthCard>
  )
}

export default function RegisterPage() {
  return (
    <AuthFrame>
      <Suspense fallback={null}>
        <RegisterForm />
      </Suspense>
    </AuthFrame>
  )
}
