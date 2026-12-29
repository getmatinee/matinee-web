// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Form an admin fills to create an account with its initial password, optionally mailing the user a link to choose one

'use client'

import { useState } from 'react'
import { api } from '@/lib/api'
import { getApiErrorMessage } from '@/lib/apiError'
import { useTranslation } from '@/lib/i18n'
import { useToast } from '@/lib/useToast'
import { Dialog } from '@/components/ui/Dialog'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'
import { CheckboxField } from '@/components/ui/CheckboxField'
import { RadioRow } from '@/components/ui/RadioRow'
import { SettingRow } from '@/components/ui/Settings'
import { RowGroup } from '@/components/ui/PagedDialog'

interface CreateUserDialogProps {
  open: boolean
  linksAvailable: boolean
  onClose: () => void
  onCreated: () => void
}

const FORM_ID = 'create-user-form'

const emptyForm = { username: '', email: '', password: '', first_name: '', last_name: '', is_admin: false, send_email: true }

export default function CreateUserDialog({ open, linksAvailable, onClose, onCreated }: CreateUserDialogProps) {
  const { t } = useTranslation()
  const toast = useToast()
  const [form, setForm] = useState(emptyForm)
  const [busy, setBusy] = useState(false)
  const byLink = linksAvailable && form.send_email

  const edit = (patch: Partial<typeof emptyForm>) => setForm((prev) => ({ ...prev, ...patch }))

  const close = () => {
    setForm(emptyForm)
    onClose()
  }

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!byLink && form.password.length < 8) {
      toast.error('profilesAccess.passwordMinLength')
      return
    }
    setBusy(true)
    try {
      const { data } = await api.post('/admin/users', { ...form, send_email: byLink, password: byLink ? '' : form.password })
      toast.success(byLink && data?.email_sent === false ? 'profilesAccess.userCreatedNoMail' : 'profilesAccess.userCreated')
      onCreated()
      close()
    } catch (error) {
      toast.errorMessage(getApiErrorMessage(error, t('profilesAccess.userCreateFailed'), t))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog
      open={open}
      onClose={close}
      size="md"
      title={t('profilesAccess.createUserTitle')}
      footer={
        <>
          <Button variant="ghost" onClick={close} disabled={busy}>
            {t('common.cancel')}
          </Button>
          <Button type="submit" form={FORM_ID} variant="primary" loading={busy}>
            {t('profilesAccess.createUser')}
          </Button>
        </>
      }
    >
      <form id={FORM_ID} onSubmit={submit}>
        <RowGroup>
          <SettingRow as="label" compact label={t('common.username')}>
            <Input value={form.username} onChange={(e) => edit({ username: e.target.value })} required autoComplete="off" />
          </SettingRow>
          <SettingRow as="label" compact label={t('common.email')}>
            <Input type="email" value={form.email} onChange={(e) => edit({ email: e.target.value })} required autoComplete="off" />
          </SettingRow>
          <CheckboxField
            variant="row"
            className="py-3"
            label={t('common.administrator')}
            description={t('profilesAccess.administratorHint')}
            checked={form.is_admin}
            onChange={(e) => edit({ is_admin: e.target.checked })}
          />
        </RowGroup>
        <RowGroup title={t('common.password')}>
          <RadioRow
            name="access"
            checked={byLink}
            disabled={!linksAvailable}
            onChange={() => edit({ send_email: true })}
            title={t('profilesAccess.sendWelcomeEmail')}
            hint={t(linksAvailable ? 'profilesAccess.sendWelcomeHint' : 'profilesAccess.sendWelcomeUnavailable')}
          />
          <div>
            <RadioRow
              name="access"
              checked={!byLink}
              onChange={() => edit({ send_email: false })}
              title={t('profilesAccess.initialPassword')}
            />
            {!byLink && (
              <div className="pb-4 pl-7">
                <Input
                  type="password"
                  aria-label={t('common.password')}
                  value={form.password}
                  onChange={(e) => edit({ password: e.target.value })}
                  required
                  minLength={8}
                  autoComplete="new-password"
                  placeholder={t('profilesAccess.initialPasswordHint')}
                />
              </div>
            )}
          </div>
        </RowGroup>
      </form>
    </Dialog>
  )
}
