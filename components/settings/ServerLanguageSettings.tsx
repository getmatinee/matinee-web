// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// General server settings from default language, timezone and hour format over debug and self-registration to branding
'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import Image from 'next/image'
import { FiCopy } from 'react-icons/fi'
import { api, apiUrl } from '@/lib/api'
import { LOCALE_LABELS, SUPPORTED_LOCALES, useTranslation } from '@/lib/i18n'
import { normalizeLocale } from '@/lib/i18n/locales'
import { detectedTimezone, emitServerDateTime, HourFormat, normalizeHourFormat } from '@/lib/datetime'
import { useAuth } from '@/contexts/AuthContext'
import { useRefreshBrand } from '@/contexts/BrandContext'
import { THEME_OPTIONS } from '@/contexts/ThemeContext'
import { pick } from '@/lib/autosave'
import { blurOnEnter, useAutosave } from '@/lib/useAutosave'
import { loadServerSettings, saveServerSettings, type SettingsBlob } from '@/lib/serverSettings'
import { useToast } from '@/lib/useToast'
import { SettingRow, SettingsSection } from '@/components/ui/Settings'
import { Alert } from '@/components/ui/Alert'
import { Button, IconButton } from '@/components/ui/Button'
import { Input, Select } from '@/components/ui/Input'
import { CheckboxField } from '@/components/ui/CheckboxField'
import { copyText } from '@/lib/clipboard'

interface RegistrationSecretRow {
  id: string
  secret: string
  created_at: string
}

interface ServerForm {
  default_language: string
  default_theme: string
  timezone: string
  hour_format: HourFormat
  debug: boolean
  problem_banner_hidden: boolean
  allow_self_registration: boolean
  require_registration_secret: boolean
  brand_name: string
  public_web_url: string
  public_api_url: string
  local_discovery_enabled: boolean
  local_discovery_name: string
}

type FormKey = keyof ServerForm

function toForm(data: SettingsBlob): ServerForm {
  return {
    default_language: normalizeLocale(data.default_language),
    default_theme: data.default_theme || 'dark',
    timezone: data.timezone || detectedTimezone(),
    hour_format: normalizeHourFormat(data.hour_format),
    debug: Boolean(data.debug),
    problem_banner_hidden: Boolean(data.problem_banner_hidden),
    allow_self_registration: Boolean(data.allow_self_registration),
    require_registration_secret: data.require_registration_secret !== false,
    brand_name: data.brand_name || '',
    public_web_url: data.public_web_url || '',
    public_api_url: data.public_api_url || '',
    local_discovery_enabled: data.local_discovery_enabled !== false,
    local_discovery_name: data.local_discovery_name || '',
  }
}

export default function ServerLanguageSettings() {
  const { t } = useTranslation()
  const { refreshStatus, sso } = useAuth()
  const refreshBrand = useRefreshBrand()
  const toast = useToast()
  const [logoPreviewUrl, setLogoPreviewUrl] = useState<string | null>(null)
  const [hasLogo, setHasLogo] = useState(false)
  const [uploadingLogo, setUploadingLogo] = useState(false)
  const logoInputRef = useRef<HTMLInputElement>(null)
  const [unusedSecrets, setUnusedSecrets] = useState<RegistrationSecretRow[]>([])
  const [generatingSecret, setGeneratingSecret] = useState(false)
  const [loading, setLoading] = useState(true)

  const loadSecrets = useCallback(async () => {
    try {
      const { data } = await api.get('/settings/registration-secrets')
      setUnusedSecrets(data.secrets || [])
    } catch {
      setUnusedSecrets([])
    }
  }, [])

  const { draft, reset, edit, commit } = useAutosave<ServerForm>({
    // The server normalizes what it stores, so the saved fields are read back after the write
    save: async (patch) => {
      await saveServerSettings('/settings/server', patch)
      return pick(toForm(await loadServerSettings('/settings/server')), Object.keys(patch) as FormKey[])
    },
    onSaved: async (patch) => {
      const has = (...keys: FormKey[]) => keys.some((key) => key in patch)
      if (draft && has('timezone', 'hour_format')) {
        emitServerDateTime(patch.timezone ?? draft.timezone, patch.hour_format ?? draft.hour_format)
      }
      if (has('default_language', 'default_theme', 'timezone', 'hour_format', 'allow_self_registration')) {
        await refreshStatus()
      }
      if (has('brand_name')) await refreshBrand()
      if (has('allow_self_registration', 'require_registration_secret')) await loadSecrets()
    },
  })

  const timezones = useMemo(() => {
    try {
      const values = (Intl as unknown as { supportedValuesOf?: (key: string) => string[] })
        .supportedValuesOf?.('timeZone')
      return values ?? []
    } catch {
      return []
    }
  }, [])

  const loadForm = useCallback(async () => {
    const data = await loadServerSettings('/settings/server')
    reset(toForm(data))
    const logoPath = data.brand_logo_path as string | undefined
    setHasLogo(Boolean(logoPath))
    setLogoPreviewUrl(logoPath ? apiUrl('/branding/logo') : null)
  }, [reset])

  useEffect(() => {
    Promise.all([loadForm(), loadSecrets(), refreshStatus()])
      .catch(() => {})
      .finally(() => setLoading(false))
  }, [loadForm, loadSecrets, refreshStatus])

  const generateSecret = async () => {
    setGeneratingSecret(true)
    try {
      await api.post('/settings/registration-secrets')
      await loadSecrets()
      toast.success('serverSettings.secretGenerated')
    } catch {
      toast.error('serverSettings.secretGenerateFailed')
    } finally {
      setGeneratingSecret(false)
    }
  }

  const copySecret = async (secret: string) => {
    if (await copyText(secret)) toast.success('common.copied')
    else toast.error('common.copyFailed')
  }

  const handleLogoRemove = async () => {
    setUploadingLogo(true)
    try {
      await api.delete('/settings/branding/logo')
      setHasLogo(false)
      setLogoPreviewUrl('')
      await refreshBrand()
      toast.success('serverSettings.logoRemoved')
    } catch {
      toast.error('serverSettings.logoRemoveFailed')
    } finally {
      setUploadingLogo(false)
    }
  }

  const handleLogoUpload = async (file: File) => {
    setUploadingLogo(true)
    try {
      const formData = new FormData()
      formData.append('logo', file)
      await api.post('/settings/branding/logo', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      })
      setHasLogo(true)
      setLogoPreviewUrl(`${apiUrl('/branding/logo')}?t=${Date.now()}`)
      await refreshBrand()
      toast.success('serverSettings.logoUploaded')
    } catch {
      toast.error('serverSettings.logoUploadFailed')
    } finally {
      setUploadingLogo(false)
      if (logoInputRef.current) logoInputRef.current.value = ''
    }
  }

  if (!draft) return <p className="body-secondary">{loading ? t('common.loading') : t('common.error')}</p>

  const showInsecureWarning = draft.allow_self_registration && !draft.require_registration_secret
  const tzOptions =
    draft.timezone && !timezones.includes(draft.timezone) ? [draft.timezone, ...timezones] : timezones

  return (
    <div className="space-y-6">
      <SettingsSection title={t('serverSettings.regional')}>
        <SettingRow as="label" label={t('serverSettings.defaultLanguage')} hint={t('serverSettings.defaultLanguageHint')}>
          <Select value={draft.default_language} onChange={(e) => commit({ default_language: e.target.value })}>
            {SUPPORTED_LOCALES.map((code) => (
              <option key={code} value={code}>
                {LOCALE_LABELS[code]}
              </option>
            ))}
          </Select>
        </SettingRow>
        <SettingRow as="label" label={t('serverSettings.timezone')} hint={t('serverSettings.timezoneHint')}>
          <Select value={draft.timezone} onChange={(e) => commit({ timezone: e.target.value })}>
            {tzOptions.map((tz) => (
              <option key={tz} value={tz}>
                {tz}
              </option>
            ))}
          </Select>
        </SettingRow>
        <SettingRow as="label" label={t('serverSettings.hourFormat')}>
          <Select
            value={draft.hour_format}
            onChange={(e) => commit({ hour_format: normalizeHourFormat(e.target.value) })}
          >
            <option value="12">{t('serverSettings.hourFormat12')}</option>
            <option value="24">{t('serverSettings.hourFormat24')}</option>
          </Select>
        </SettingRow>
      </SettingsSection>

      <SettingsSection title={t('serverSettings.registration')}>
        {sso.active && (
          <div className="py-4">
            <Alert tone="neutral">{t('serverSettings.ssoLocked')}</Alert>
          </div>
        )}
        <CheckboxField
          variant="row"
          className="py-4"
          label={t('serverSettings.allowSelfRegistration')}
          checked={draft.allow_self_registration}
          onChange={(e) => commit({ allow_self_registration: e.target.checked })}
          disabled={sso.active}
        />
        <CheckboxField
          variant="row"
          className="py-4"
          label={t('serverSettings.requireRegistrationSecret')}
          checked={draft.require_registration_secret}
          onChange={(e) => commit({ require_registration_secret: e.target.checked })}
          disabled={!draft.allow_self_registration || sso.active}
        />
        {!sso.active && draft.allow_self_registration && draft.require_registration_secret && (
          <div className="py-4">
            <div className="flex items-center justify-between gap-6">
              <div className="min-w-0">
                <p className="text-sm font-medium">{t('serverSettings.registrationSecrets')}</p>
                <p className="hint">{t('serverSettings.registrationSecretHint')}</p>
              </div>
              <Button variant="secondary" onClick={generateSecret} loading={generatingSecret}>
                {t('serverSettings.generateSecret')}
              </Button>
            </div>
            {unusedSecrets.length === 0 && <p className="body-secondary mt-3">{t('serverSettings.noUnusedSecrets')}</p>}
            <ul className="mt-2 divide-y divide-line-subtle">
              {unusedSecrets.map((row) => (
                <li key={row.id} className="flex items-center justify-between gap-3 py-1">
                  <span className="select-all text-sm tabular-nums">{row.secret}</span>
                  <IconButton onClick={() => copySecret(row.secret)} title={t('serverSettings.copySecret')} aria-label={t('serverSettings.copySecret')}>
                    <FiCopy />
                  </IconButton>
                </li>
              ))}
            </ul>
          </div>
        )}
        {!sso.active && showInsecureWarning && (
          <div className="py-4">
            <Alert tone="warning">{t('serverSettings.registrationInsecureWarning')}</Alert>
          </div>
        )}
      </SettingsSection>

      <SettingsSection title={t('common.appearance')}>
        <SettingRow as="label" label={t('serverSettings.defaultTheme')} hint={t('serverSettings.defaultThemeHint')}>
          <Select value={draft.default_theme} onChange={(e) => commit({ default_theme: e.target.value })}>
            {THEME_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {t(option.labelKey)}
              </option>
            ))}
          </Select>
        </SettingRow>
        <SettingRow as="label" label={t('serverSettings.brandName')} hint={t('serverSettings.brandNameHint')}>
          <Input
            type="text"
            value={draft.brand_name}
            onChange={(e) => edit({ brand_name: e.target.value })}
            onBlur={() => commit({ brand_name: draft.brand_name.trim() })}
            onKeyDown={blurOnEnter}
            placeholder={t('serverSettings.brandNamePlaceholder')}
          />
        </SettingRow>
        <SettingRow layout="stacked" label={t('serverSettings.brandLogo')} hint={t('serverSettings.brandLogoHint')}>
          {logoPreviewUrl && hasLogo && (
            <Image
              src={logoPreviewUrl}
              alt=""
              width={180}
              height={48}
              className="h-10 max-w-[140px] object-contain mr-2"
              unoptimized
            />
          )}
          <input
            ref={logoInputRef}
            type="file"
            name="logo"
            accept="image/png,image/jpeg,image/webp,image/svg+xml"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0]
              if (file) handleLogoUpload(file)
            }}
          />
          <Button variant="secondary" onClick={() => logoInputRef.current?.click()} loading={uploadingLogo}>
            {t('serverSettings.uploadLogo')}
          </Button>
          {hasLogo && (
            <Button variant="danger" onClick={handleLogoRemove} disabled={uploadingLogo}>
              {t('serverSettings.removeLogo')}
            </Button>
          )}
        </SettingRow>
      </SettingsSection>

      <SettingsSection title={t('serverSettings.publicUrls')}>
        <SettingRow as="label" label={t('serverSettings.publicWebUrl')} hint={t('serverSettings.publicWebUrlHint')}>
          <Input
            type="url"
            value={draft.public_web_url}
            onChange={(e) => edit({ public_web_url: e.target.value })}
            onBlur={() => commit({ public_web_url: draft.public_web_url.trim() })}
            onKeyDown={blurOnEnter}
            placeholder={t('serverSettings.publicWebUrlPlaceholder')}
          />
        </SettingRow>
        <SettingRow as="label" label={t('serverSettings.publicApiUrl')} hint={t('serverSettings.publicApiUrlHint')}>
          <Input
            type="url"
            value={draft.public_api_url}
            onChange={(e) => edit({ public_api_url: e.target.value })}
            onBlur={() => commit({ public_api_url: draft.public_api_url.trim() })}
            onKeyDown={blurOnEnter}
            placeholder={t('serverSettings.publicApiUrlPlaceholder')}
          />
        </SettingRow>
      </SettingsSection>

      <SettingsSection title={t('serverSettings.homeNetwork')}>
        <CheckboxField
          variant="row"
          className="py-4"
          label={t('serverSettings.localDiscovery')}
          description={t('serverSettings.localDiscoveryHint')}
          checked={draft.local_discovery_enabled}
          onChange={(e) => commit({ local_discovery_enabled: e.target.checked })}
        />
        <SettingRow as="label" label={t('serverSettings.localDiscoveryName')} hint={t('serverSettings.localDiscoveryNameHint')}>
          <Input
            value={draft.local_discovery_name}
            maxLength={63}
            disabled={!draft.local_discovery_enabled}
            onChange={(e) => edit({ local_discovery_name: e.target.value })}
            onBlur={() => commit({ local_discovery_name: draft.local_discovery_name.trim() })}
            onKeyDown={blurOnEnter}
            placeholder={t('serverSettings.localDiscoveryNamePlaceholder')}
          />
        </SettingRow>
      </SettingsSection>

      <SettingsSection title={t('serverSettings.diagnostics')}>
        <CheckboxField
          variant="row"
          className="py-4"
          label={t('serverSettings.debug')}
          description={t('serverSettings.debugHint')}
          checked={draft.debug}
          onChange={(e) => commit({ debug: e.target.checked })}
        />
        <CheckboxField
          variant="row"
          className="py-4"
          label={t('serverSettings.problemBanner')}
          description={t('serverSettings.problemBannerHint')}
          checked={!draft.problem_banner_hidden}
          onChange={(e) => commit({ problem_banner_hidden: !e.target.checked })}
        />
      </SettingsSection>
    </div>
  )
}
