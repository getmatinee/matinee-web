// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Admin email settings with the SMTP credentials, STARTTLS, a test mail and the outbox every other mail goes through

'use client'

import { useCallback, useEffect, useState } from 'react'
import { FiRefreshCw } from 'react-icons/fi'
import { api } from '@/lib/api'
import { getApiErrorMessage } from '@/lib/apiError'
import { useToast } from '@/lib/useToast'
import { useDateTimeFormat, useTranslation } from '@/lib/i18n'
import { SettingRow, SettingsSection } from '@/components/ui/Settings'
import { RetryAlert } from '@/components/ui/Alert'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'
import { SecretInput } from '@/components/ui/SecretInput'
import { CheckboxField } from '@/components/ui/CheckboxField'
import { Badge, type BadgeTone } from '@/components/ui/Badge'

interface EmailSettingsData {
  enabled: boolean
  smtp_host: string
  smtp_port: number
  smtp_username: string
  from_email: string
  from_name: string
  use_starttls: boolean
}

const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

interface QueueEntry {
  id: string
  recipient: string
  subject: string
  status: 'pending' | 'sent' | 'failed'
  attempts: number
  last_error?: string
  next_attempt_at: string
  sent_at?: string
  created_at: string
}

interface QueueState {
  entries: QueueEntry[]
  pending: number
  failed: number
}

const QUEUE_TONES: Record<QueueEntry['status'], BadgeTone> = { pending: 'warning', sent: 'success', failed: 'danger' }

function MailQueue() {
  const { t } = useTranslation()
  const { formatDateTime } = useDateTimeFormat()
  const toast = useToast()
  const [queue, setQueue] = useState<QueueState | null>(null)
  const [failed, setFailed] = useState(false)
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    try {
      const { data } = await api.get('/settings/email/queue')
      setQueue({ entries: data.entries ?? [], pending: data.pending ?? 0, failed: data.failed ?? 0 })
      setFailed(false)
    } catch {
      setQueue(null)
      setFailed(true)
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  const act = async (run: () => Promise<unknown>) => {
    setBusy(true)
    try {
      await run()
      await load()
    } catch (error) {
      toast.errorMessage(getApiErrorMessage(error, t('emailSettings.queueActionFailed')))
    } finally {
      setBusy(false)
    }
  }

  return (
    <SettingsSection
      title={t('emailSettings.queueTitle')}
      description={t('emailSettings.queueDesc')}
      actions={
        <div className="flex items-center gap-2">
          {queue && queue.pending > 0 && <Badge tone="warning">{t('emailSettings.queuePending', { count: String(queue.pending) })}</Badge>}
          {queue && queue.failed > 0 && <Badge tone="danger">{t('emailSettings.queueFailed', { count: String(queue.failed) })}</Badge>}
          <Button variant="ghost" size="sm" onClick={() => void load()} disabled={busy} aria-label={t('common.refresh')}>
            <FiRefreshCw />
          </Button>
        </div>
      }
    >
      {failed ? (
        <RetryAlert className="my-4" retryLabel={t('common.retry')} onRetry={() => void load()}>
          {t('emailSettings.queueLoadFailed')}
        </RetryAlert>
      ) : queue === null ? (
        <p className="body-secondary py-4">{t('common.loading')}</p>
      ) : queue.entries.length === 0 ? (
        <p className="body-secondary py-4">{t('emailSettings.queueEmpty')}</p>
      ) : (
        <ul>
          {queue.entries.map((entry) => (
            <li key={entry.id} className="tile flex flex-wrap items-center gap-3">
              <Badge tone={QUEUE_TONES[entry.status]} className="shrink-0">
                {t(`emailSettings.status.${entry.status}`)}
              </Badge>
              <span className="min-w-0 flex-1">
                <span className="block truncate">{entry.subject}</span>
                <span className="caption block truncate">
                  {entry.recipient}
                  {', '}
                  {formatDateTime(entry.sent_at ?? entry.created_at)}
                  {entry.attempts > 0 ? `, ${t('emailSettings.attempts', { count: String(entry.attempts) })}` : ''}
                </span>
                {entry.last_error && entry.status !== 'sent' && (
                  <span className="caption block truncate text-danger-300">{entry.last_error}</span>
                )}
              </span>
              {entry.status !== 'sent' && (
                <Button variant="secondary" size="sm" disabled={busy} onClick={() => void act(() => api.post(`/settings/email/queue/${entry.id}/retry`))}>
                  {t('emailSettings.retry')}
                </Button>
              )}
              <Button variant="ghost" size="sm" disabled={busy} onClick={() => void act(() => api.delete(`/settings/email/queue/${entry.id}`))}>
                {t('emailSettings.discard')}
              </Button>
            </li>
          ))}
        </ul>
      )}
    </SettingsSection>
  )
}

function validateEmailTestForm(
  settings: EmailSettingsData,
  smtpPassword: string,
  passwordConfigured: boolean,
): string | null {
  if (!settings.smtp_host.trim()) {
    return 'emailSettings.validation.hostRequired'
  }
  if (settings.smtp_port < 1 || settings.smtp_port > 65535) {
    return 'emailSettings.validation.portInvalid'
  }
  if (!settings.smtp_username.trim()) {
    return 'emailSettings.validation.usernameRequired'
  }
  const fromEmail = settings.from_email.trim() || settings.smtp_username.trim()
  if (!emailPattern.test(fromEmail)) {
    return 'emailSettings.validation.fromEmailRequired'
  }
  if (!smtpPassword && !passwordConfigured) {
    return 'emailSettings.validation.passwordRequired'
  }
  return null
}

export default function EmailSettings() {
  const { t } = useTranslation()
  const toast = useToast()
  const [saving, setSaving] = useState(false)
  const [settings, setSettings] = useState<EmailSettingsData | null>(null)
  const [smtpPassword, setSmtpPassword] = useState('')
  const [passwordConfigured, setPasswordConfigured] = useState(false)
  const [loading, setLoading] = useState(true)
  const [testing, setTesting] = useState(false)
  const [testError, setTestError] = useState('')

  const load = useCallback(() => {
    setLoading(true)
    api
      .get('/settings/email')
      .then(({ data }) => {
        setSettings({
          enabled: data.enabled ?? false,
          smtp_host: data.smtp_host || 'smtp.office365.com',
          smtp_port: data.smtp_port || 587,
          smtp_username: data.smtp_username || '',
          from_email: data.from_email || '',
          from_name: data.from_name || '',
          use_starttls: data.use_starttls !== false,
        })
        setPasswordConfigured(Boolean(data.password_configured))
      })
      .catch(() => {})
      .finally(() => setLoading(false))
  }, [])

  useEffect(() => {
    load()
  }, [load])

  const persist = async (settings: EmailSettingsData, password: string | null | undefined, successMessage = 'common.savedSuccess') => {
    setSaving(true)
    try {
      const payload: Record<string, unknown> = { ...settings }
      if (password !== undefined) payload.smtp_password = password
      const { data } = await api.put('/settings/email', payload)
      setPasswordConfigured(Boolean(data.password_configured))
      setSmtpPassword('')
      setSettings({
        enabled: data.enabled ?? false,
        smtp_host: data.smtp_host || settings.smtp_host,
        smtp_port: data.smtp_port || settings.smtp_port,
        smtp_username: data.smtp_username ?? settings.smtp_username,
        from_email: data.from_email ?? settings.from_email,
        from_name: data.from_name ?? settings.from_name,
        use_starttls: data.use_starttls !== false,
      })
      toast.success(successMessage)
    } catch (error) {
      const message = getApiErrorMessage(error, 'emailSettings.saveFailed')
      if (message === 'emailSettings.saveFailed') toast.error(message)
      else toast.errorMessage(message)
    } finally {
      setSaving(false)
    }
  }

  const save = async () => {
    if (!settings) return
    const validationKey = validateEmailTestForm(settings, smtpPassword, passwordConfigured)
    if (validationKey) {
      toast.error(validationKey)
      return
    }
    await persist(settings, smtpPassword || undefined)
  }

  // Sending needs a password, so removing it always switches sending off
  const clearPassword = async () => {
    if (settings) await persist(settings, null, 'emailSettings.passwordCleared')
  }

  const sendTest = async () => {
    if (!settings) return

    const validationKey = validateEmailTestForm(settings, smtpPassword, passwordConfigured)
    if (validationKey) {
      toast.error(validationKey)
      setTestError(t(validationKey))
      return
    }

    setTesting(true)
    setTestError('')
    try {
      const payload: Record<string, unknown> = { ...settings, enabled: true }
      if (smtpPassword) payload.smtp_password = smtpPassword
      const { data } = await api.post('/settings/email/test', payload)
      toast.success('emailSettings.testSent', { to: data.to })
    } catch (error) {
      const fallbackKey = 'emailSettings.testFailed'
      const message = getApiErrorMessage(error, fallbackKey)
      if (message === fallbackKey) {
        toast.error(fallbackKey)
        setTestError(t(fallbackKey))
      } else {
        toast.errorMessage(message)
        setTestError(message)
      }
    } finally {
      setTesting(false)
    }
  }

  return (
    <div className="space-y-6">
      <SettingsSection title={t('emailSettings.title')} description={t('emailSettings.subtitle')}>
        {loading ? (
          <p className="body-secondary py-4">{t('common.loading')}</p>
        ) : !settings ? (
          <RetryAlert className="my-4" retryLabel={t('common.retry')} onRetry={load}>
            {t('emailSettings.loadFailed')}
          </RetryAlert>
        ) : (
          <>
            <CheckboxField
              variant="row"
              className="py-2"
              label={t('emailSettings.enabled')}
              checked={settings.enabled}
              onChange={(e) => setSettings({ ...settings, enabled: e.target.checked })}
            />
            <CheckboxField
              variant="row"
              className="py-2"
              label={t('emailSettings.useStartTLS')}
              checked={settings.use_starttls}
              disabled={!settings.enabled}
              onChange={(e) => setSettings({ ...settings, use_starttls: e.target.checked })}
            />
            <SettingRow as="label" compact disabled={!settings.enabled} label={t('emailSettings.smtpHost')}>
              <Input
                value={settings.smtp_host}
                disabled={!settings.enabled}
                onChange={(e) => setSettings({ ...settings, smtp_host: e.target.value })}
              />
            </SettingRow>
            <SettingRow as="label" compact disabled={!settings.enabled} label={t('emailSettings.smtpPort')}>
              <Input
                type="number"
                value={settings.smtp_port}
                disabled={!settings.enabled}
                onChange={(e) => setSettings({ ...settings, smtp_port: parseInt(e.target.value, 10) || 587 })}
                fullWidth={false}
                className="w-32"
              />
            </SettingRow>
            <SettingRow as="label" compact disabled={!settings.enabled} label={t('emailSettings.smtpUsername')}>
              <Input
                value={settings.smtp_username}
                disabled={!settings.enabled}
                onChange={(e) => setSettings({ ...settings, smtp_username: e.target.value })}
              />
            </SettingRow>
            <SettingRow as="label" compact disabled={!settings.enabled} label={t('emailSettings.smtpPassword')}>
              <SecretInput
                value={smtpPassword}
                stored={passwordConfigured}
                disabled={!settings.enabled}
                autoComplete="new-password"
                onChange={(e) => setSmtpPassword(e.target.value)}
                onClear={() => void clearPassword()}
              />
            </SettingRow>
            <SettingRow as="label" compact disabled={!settings.enabled} label={t('emailSettings.fromEmail')}>
              <Input
                value={settings.from_email}
                disabled={!settings.enabled}
                onChange={(e) => setSettings({ ...settings, from_email: e.target.value })}
              />
            </SettingRow>
            <SettingRow as="label" compact disabled={!settings.enabled} label={t('emailSettings.fromName')}>
              <Input
                value={settings.from_name}
                disabled={!settings.enabled}
                onChange={(e) => setSettings({ ...settings, from_name: e.target.value })}
              />
            </SettingRow>
          </>
        )}
      </SettingsSection>
      {settings && !loading && (
        <div className="flex flex-wrap items-center justify-end gap-3">
          {testError && (
            <p className="text-sm text-danger-300 mr-auto" role="alert">
              {testError}
            </p>
          )}
          <Button variant="secondary" onClick={sendTest} loading={testing} disabled={!settings.enabled}>
            {t('emailSettings.sendTest')}
          </Button>
          <Button variant="primary" onClick={save} disabled={saving}>
            {saving ? t('common.saving') : t('common.save')}
          </Button>
        </div>
      )}
      <MailQueue />
    </div>
  )
}
