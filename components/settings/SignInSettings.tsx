// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Password, second factor and profile PIN of the user's own account, each with its form below the row
'use client'

import { useState } from 'react'
import { api } from '@/lib/api'
import { getApiErrorMessage } from '@/lib/apiError'
import { useTranslation } from '@/lib/i18n'
import { useToast } from '@/lib/useToast'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'
import { ActionRow, FormRow, RowGroup } from '@/components/ui/PagedDialog'
import { Field } from '@/components/ui/Typography'
import ProfilePinForm from '@/components/settings/ProfilePinForm'

const CODE_LENGTH = 6

type OpenForm = 'password' | 'twoFactor' | 'pin' | null

interface TwoFactorSetup {
  secret: string
  qr_code: string
}

interface FormProps {
  onDone: () => Promise<void> | void
}

function PasswordForm({ onDone }: FormProps) {
  const { t } = useTranslation()
  const toast = useToast()
  const [current, setCurrent] = useState('')
  const [next, setNext] = useState('')
  const [again, setAgain] = useState('')
  const [busy, setBusy] = useState(false)

  const submit = async (event: React.FormEvent) => {
    event.preventDefault()
    if (next !== again) {
      toast.error('toast.passwordMismatch')
      return
    }
    setBusy(true)
    try {
      await api.put('/me/password', { current_password: current, new_password: next }, { skipAuthRedirect: true })
      toast.success('userSettings.passwordChanged')
      await onDone()
    } catch (error) {
      toast.errorMessage(getApiErrorMessage(error, t('toast.passwordChangeFailed')))
    } finally {
      setBusy(false)
    }
  }

  return (
    <form onSubmit={submit} className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={t('userSettings.currentPassword')} className="sm:col-span-2">
          <Input
            type="password"
            name="currentPassword"
            autoComplete="current-password"
            value={current}
            onChange={(e) => setCurrent(e.target.value)}
          />
        </Field>
        <Field label={t('userSettings.newPassword')}>
          <Input type="password" name="newPassword" autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)} />
        </Field>
        <Field label={t('userSettings.confirmPassword')}>
          <Input
            type="password"
            name="confirmPassword"
            autoComplete="new-password"
            value={again}
            onChange={(e) => setAgain(e.target.value)}
          />
        </Field>
      </div>
      <div className="flex items-center justify-between gap-4">
        <p className="body-secondary">{t('userSettings.passwordSignsOut')}</p>
        <Button type="submit" variant="primary" loading={busy} disabled={!current || !next || !again}>
          {t('userSettings.changePassword')}
        </Button>
      </div>
    </form>
  )
}

function TwoFactorSetupForm({ setup, onDone }: FormProps & { setup: TwoFactorSetup }) {
  const { t } = useTranslation()
  const toast = useToast()
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)

  const submit = async (event: React.FormEvent) => {
    event.preventDefault()
    setBusy(true)
    try {
      await api.post('/me/totp/verify', { code: code.trim() })
      toast.success('userSettings.twoFactorEnabledToast')
      await onDone()
    } catch (error) {
      toast.errorMessage(getApiErrorMessage(error, t('userSettings.twoFactorInvalidCode')))
    } finally {
      setBusy(false)
    }
  }

  return (
    <form onSubmit={submit} className="flex flex-wrap items-start gap-5">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={setup.qr_code} alt={t('userSettings.twoFactorQrAlt')} className="size-40 shrink-0 rounded-control bg-[#fff] p-2" />
      <div className="min-w-0 flex-1 basis-60 space-y-3">
        <p className="body-secondary">{t('userSettings.twoFactorScanHint')}</p>
        <p className="caption break-all">
          {t('userSettings.twoFactorManualKey')} <span className="text-ink-70">{setup.secret}</span>
        </p>
        <div className="flex gap-3">
          <Input
            fullWidth={false}
            value={code}
            onChange={(e) => setCode(e.target.value)}
            inputMode="numeric"
            autoComplete="one-time-code"
            aria-label={t('login.authCode')}
            placeholder="123456"
            className="w-32 tracking-widest"
          />
          <Button type="submit" variant="primary" loading={busy} disabled={code.trim().length < CODE_LENGTH}>
            {t('common.confirm')}
          </Button>
        </div>
      </div>
    </form>
  )
}

function TwoFactorOffForm({ onDone }: FormProps) {
  const { t } = useTranslation()
  const toast = useToast()
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)

  const submit = async (event: React.FormEvent) => {
    event.preventDefault()
    setBusy(true)
    try {
      await api.post('/me/totp/disable', { password }, { skipAuthRedirect: true })
      toast.success('userSettings.twoFactorDisabledToast')
      await onDone()
    } catch (error) {
      toast.errorMessage(getApiErrorMessage(error, t('userSettings.twoFactorDisableFailed')))
    } finally {
      setBusy(false)
    }
  }

  return (
    <form onSubmit={submit} className="flex items-end gap-3">
      <Field label={t('userSettings.currentPassword')} className="min-w-0 flex-1">
        <Input
          type="password"
          name="twoFactorPassword"
          autoComplete="current-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
      </Field>
      <Button type="submit" variant="danger" loading={busy} disabled={!password}>
        {t('common.turnOff')}
      </Button>
    </form>
  )
}

export default function SignInSettings({
  account,
  onChanged,
  onPasswordChanged,
}: {
  account: Record<string, any>
  onChanged: () => Promise<void>
  onPasswordChanged: () => void
}) {
  const { t } = useTranslation()
  const toast = useToast()
  const [open, setOpen] = useState<OpenForm>(null)
  const [setup, setSetup] = useState<TwoFactorSetup | null>(null)
  const twoFactor = Boolean(account.two_factor_enabled)
  const pinSet = Boolean(account.profile_pin_set)
  const state = (on: boolean) => t(on ? 'common.on' : 'common.off')
  const toggle = (form: OpenForm) => setOpen((prev) => (prev === form ? null : form))
  const finish = async () => {
    setOpen(null)
    await onChanged()
  }

  const toggleTwoFactor = async () => {
    if (twoFactor || open === 'twoFactor') {
      toggle('twoFactor')
      return
    }
    try {
      const { data } = await api.post('/me/totp/setup')
      setSetup(data)
      setOpen('twoFactor')
    } catch (error) {
      toast.errorMessage(getApiErrorMessage(error, t('userSettings.twoFactorSetupFailed')))
    }
  }

  return (
    <RowGroup title={t('userSettings.signIn')}>
      {account.auth_provider ? (
        <ActionRow label={t('common.password')} hint={t('userSettings.directoryManaged')} />
      ) : (
        <FormRow label={t('common.password')} action={t('common.change')} open={open === 'password'} onToggle={() => toggle('password')}>
          <PasswordForm onDone={onPasswordChanged} />
        </FormRow>
      )}
      <FormRow
        label={t('userSettings.twoFactorTitle')}
        hint={t('userSettings.twoFactorHint')}
        status={state(twoFactor)}
        action={t(twoFactor ? 'common.turnOff' : 'common.setUp')}
        open={open === 'twoFactor'}
        onToggle={() => void toggleTwoFactor()}
      >
        {twoFactor ? <TwoFactorOffForm onDone={finish} /> : setup && <TwoFactorSetupForm setup={setup} onDone={finish} />}
      </FormRow>
      <FormRow
        label={t('profilePin.title')}
        hint={t('profilePin.hint')}
        status={state(pinSet)}
        action={t(pinSet ? 'common.change' : 'common.setUp')}
        open={open === 'pin'}
        onToggle={() => toggle('pin')}
      >
        <ProfilePinForm pinSet={pinSet} twoFactor={twoFactor} onChanged={finish} />
      </FormRow>
    </RowGroup>
  )
}
