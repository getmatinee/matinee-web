// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Form for the account's profile PIN, which the TV and phone apps ask for before they switch to this account
'use client'

import { useState } from 'react'
import { api } from '@/lib/api'
import { getApiErrorMessage } from '@/lib/apiError'
import { useTranslation } from '@/lib/i18n'
import { useToast } from '@/lib/useToast'
import { Field } from '@/components/ui/Typography'
import { Input } from '@/components/ui/Input'
import { Button } from '@/components/ui/Button'

const PIN_PATTERN = /^[0-9]{4,6}$/

export default function ProfilePinForm({
  pinSet,
  twoFactor,
  onChanged,
}: {
  pinSet: boolean
  twoFactor: boolean
  onChanged: () => Promise<void> | void
}) {
  const { t } = useTranslation()
  const toast = useToast()
  const [pin, setPin] = useState('')
  const [password, setPassword] = useState('')
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)

  const proof = () => ({ password, ...(twoFactor ? { totp_code: code.trim() } : {}) })
  const proofReady = Boolean(password) && (!twoFactor || code.trim().length >= 6)

  const finish = async (message: string) => {
    setPin('')
    setPassword('')
    setCode('')
    toast.successMessage(message)
    await onChanged()
  }

  const save = async () => {
    setBusy(true)
    try {
      await api.put('/me/profile-pin', { pin, ...proof() }, { skipAuthRedirect: true })
      await finish(t('profilePin.saved'))
    } catch (error) {
      toast.errorMessage(getApiErrorMessage(error, t('profilePin.saveFailed')))
    } finally {
      setBusy(false)
    }
  }

  const remove = async () => {
    setBusy(true)
    try {
      await api.delete('/me/profile-pin', { data: proof(), skipAuthRedirect: true })
      await finish(t('profilePin.removed'))
    } catch (error) {
      toast.errorMessage(getApiErrorMessage(error, t('profilePin.removeFailed')))
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={t('userSettings.currentPassword')} className="sm:col-span-2">
          <Input
            type="password"
            name="profilePinPassword"
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </Field>
        <Field label={t('common.newPin')} hint={t('profilePin.newPinHint')}>
          <Input
            type="password"
            name="profilePin"
            autoComplete="off"
            inputMode="numeric"
            maxLength={6}
            value={pin}
            onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))}
          />
        </Field>
        {twoFactor && (
          <Field label={t('login.authCode')}>
            <Input
              inputMode="numeric"
              autoComplete="one-time-code"
              placeholder="123456"
              value={code}
              onChange={(e) => setCode(e.target.value)}
            />
          </Field>
        )}
      </div>
      <div className="flex justify-end gap-3">
        {pinSet && (
          <Button variant="danger" onClick={() => void remove()} disabled={busy || !proofReady}>
            {t('profilePin.remove')}
          </Button>
        )}
        <Button variant="primary" onClick={() => void save()} disabled={busy || !PIN_PATTERN.test(pin) || !proofReady}>
          {pinSet ? t('profilePin.change') : t('common.setPin')}
        </Button>
      </div>
    </>
  )
}
