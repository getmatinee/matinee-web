// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Per-provider configuration dialog for the metadata settings page
'use client'

import { useEffect, useState } from 'react'
import { Dialog } from '@/components/ui/Dialog'
import { api } from '@/lib/api'
import { getApiErrorMessage } from '@/lib/apiError'
import { isMaskedSecret } from '@/lib/maskedSecret'
import { canTestSecret, nextSecretValue } from '@/lib/secretField'
import type { ProviderKeyStatus } from '@/lib/metadataProviders'
import { useTranslation } from '@/lib/i18n'
import { useToast } from '@/lib/useToast'
import { blurOnEnter } from '@/lib/useAutosave'
import { Button } from '@/components/ui/Button'
import { SecretInput } from '@/components/ui/SecretInput'
import { CheckboxField } from '@/components/ui/CheckboxField'
import { RowGroup } from '@/components/ui/PagedDialog'
import { Field, Hint } from '@/components/ui/Typography'

type MetadataProviderStatus = ProviderKeyStatus & { id: string }

export const SECRET_FIELDS = [
  'tmdb_api_key',
  'tvdb_api_key',
  'tvdb_pin',
  'omdb_api_key',
  'audiodb_api_key',
  'discogs_token',
  'fanarttv_api_key',
] as const

export type SecretField = (typeof SECRET_FIELDS)[number]

interface ProviderTest {
  primary: SecretField
  fields: Record<string, SecretField>
}

const KEY_PAGES: Record<string, [url: string, name: string]> = {
  tmdb: ['https://www.themoviedb.org/settings/api', 'themoviedb.org'],
  tvdb: ['https://thetvdb.com/dashboard/account/apikey', 'thetvdb.com'],
  omdb: ['https://www.omdbapi.com/apikey.aspx', 'omdbapi.com'],
  fanarttv: ['https://fanart.tv/get-an-api-key/', 'fanart.tv'],
  discogs: ['https://www.discogs.com/settings/developers', 'discogs.com'],
}

const PROVIDER_NOTES: Record<string, string> = {
  audiodb: 'metadataSettings.audiodbKeyHint',
  omdb: 'metadataSettings.omdbKeyHint',
  fanarttv: 'metadataSettings.fanarttvKeyHint',
  discogs: 'metadataSettings.discogsTokenHint',
}

// Fields left out tell the server to test the secret it stores, so only typed values are sent
const PROVIDER_TESTS: Record<string, ProviderTest> = {
  tmdb: {
    primary: 'tmdb_api_key',
    fields: { api_key: 'tmdb_api_key' },
  },
  tvdb: {
    primary: 'tvdb_api_key',
    fields: { api_key: 'tvdb_api_key', pin: 'tvdb_pin' },
  },
  omdb: {
    primary: 'omdb_api_key',
    fields: { api_key: 'omdb_api_key' },
  },
  audiodb: {
    primary: 'audiodb_api_key',
    fields: { api_key: 'audiodb_api_key' },
  },
  discogs: {
    primary: 'discogs_token',
    fields: { api_key: 'discogs_token' },
  },
  fanarttv: {
    primary: 'fanarttv_api_key',
    fields: { api_key: 'fanarttv_api_key' },
  },
}

// Each field holds the server mask while untouched, the typed replacement, or null once cleared
export type ProviderSecrets = Partial<Record<SecretField, string | null>>

export interface MetadataSettingsData {
  provider_priority: string[]
  providers_status?: MetadataProviderStatus[]
  store_mode: string
  prefer_local: boolean
  write_nfo: boolean
  rating_provider: string
  match_strictness?: string
  certification_country?: string
  online_trailers?: boolean
  providers: ProviderSecrets
}

interface ProviderConfigModalProps {
  provider: string | null
  providerLabel: string
  onClose: () => void
  settings: MetadataSettingsData
  savedProviders: ProviderSecrets
  onEdit: (patch: Partial<MetadataSettingsData>) => void
  onCommit: (patch: Partial<MetadataSettingsData>) => void
  onClearSecret: (field: SecretField) => void | Promise<void>
}

interface TestResult {
  valid: boolean
  message?: string
}

export default function ProviderConfigModal({
  provider,
  providerLabel,
  onClose,
  settings,
  savedProviders,
  onEdit,
  onCommit,
  onClearSecret,
}: ProviderConfigModalProps) {
  const { t } = useTranslation()
  const toast = useToast()
  const [testing, setTesting] = useState(false)
  const [testResult, setTestResult] = useState<TestResult | null>(null)

  const spec = provider ? PROVIDER_TESTS[provider] : undefined
  const secretsKey = spec
    ? Object.values(spec.fields)
        .map((field) => String(settings.providers[field] ?? ''))
        .join('|')
    : ''

  useEffect(() => {
    setTesting(false)
    setTestResult(null)
  }, [provider])

  useEffect(() => {
    setTestResult(null)
  }, [secretsKey])

  if (!provider) return null

  const onSharedKey = settings.providers_status?.find((entry) => entry.id === provider)?.default_key

  const runTest = async (test: ProviderTest) => {
    const payload: Record<string, string> = {}
    for (const [name, field] of Object.entries(test.fields)) {
      const typed = settings.providers[field]
      if (typed && !isMaskedSecret(typed)) payload[name] = typed
    }
    setTesting(true)
    setTestResult(null)
    try {
      const { data } = await api.post(`/settings/metadata/test/${provider}`, payload)
      setTestResult(data)
      if (data.valid) toast.success('toast.providerValid', { provider: providerLabel })
      else toast.error('toast.providerInvalid', { provider: providerLabel })
    } catch (error) {
      const message = getApiErrorMessage(error, t('toast.providerInvalid', { provider: providerLabel }))
      setTestResult({ valid: false, message })
      toast.errorMessage(message)
    } finally {
      setTesting(false)
    }
  }

  const secret = (field: SecretField, label?: string) => (
    <SecretInput
      aria-label={label}
      value={isMaskedSecret(settings.providers[field]) ? '' : (settings.providers[field] ?? '')}
      stored={isMaskedSecret(settings.providers[field])}
      onChange={(e) => onEdit({ providers: { ...settings.providers, [field]: nextSecretValue(e.target.value, savedProviders[field]) } })}
      onBlur={() => onCommit({ providers: settings.providers })}
      onKeyDown={blurOnEnter}
      onClear={() => void onClearSecret(field)}
    />
  )
  const link = KEY_PAGES[provider]
  const note = PROVIDER_NOTES[provider]
  const keyLabel = t(provider === 'discogs' ? 'metadataSettings.token' : 'metadataSettings.apiKey')

  return (
    <Dialog open onClose={onClose} title={providerLabel} size="md">
      {provider === 'local' ? (
        <RowGroup>
          <CheckboxField
            variant="row"
            className="py-3"
            label={t('metadataSettings.preferLocal')}
            description={t('metadataSettings.preferLocalHint')}
            checked={settings.prefer_local}
            onChange={(e) => onCommit({ prefer_local: e.target.checked })}
          />
          <CheckboxField
            variant="row"
            className="py-3"
            label={t('metadataSettings.writeNfo')}
            description={t('metadataSettings.writeNfoHint')}
            checked={settings.write_nfo}
            onChange={(e) => onCommit({ write_nfo: e.target.checked })}
          />
        </RowGroup>
      ) : spec ? (
        <div className="space-y-5">
          {note && <p className="body-secondary">{t(note)}</p>}
          <div>
            <p className="mb-2 text-sm font-medium">{keyLabel}</p>
            <div className="flex items-stretch gap-3">
              <div className="min-w-0 flex-1">{secret(spec.primary, keyLabel)}</div>
              <Button
                variant="secondary"
                loading={testing}
                disabled={!canTestSecret(settings.providers[spec.primary], isMaskedSecret(savedProviders[spec.primary]))}
                onClick={() => void runTest(spec)}
              >
                {t('common.test')}
              </Button>
            </div>
            {testResult ? (
              <p className={`mt-2 text-sm ${testResult.valid ? 'text-success-300' : 'text-danger-300'}`}>
                {testResult.message || t(testResult.valid ? 'metadataSettings.valid' : 'metadataSettings.invalid')}
              </p>
            ) : (
              link && (
                <Hint>
                  {t('metadataSettings.getKeyFrom')}{' '}
                  <a href={link[0]} target="_blank" rel="noopener noreferrer" className="text-primary-300 hover:underline">
                    {link[1]}
                  </a>
                </Hint>
              )
            )}
          </div>
          {provider === 'tvdb' && (
            <Field label={t('common.pin')} hint={t('metadataSettings.tvdbPinHint')}>
              {secret('tvdb_pin')}
            </Field>
          )}
          {onSharedKey && (
            <p className="body-secondary border-t border-line-subtle pt-4">
              {t('metadataSettings.sharedKeyHint', { provider: providerLabel })}
            </p>
          )}
        </div>
      ) : (
        <p className="body-secondary">{t('metadataSettings.pluginProviderInfo')}</p>
      )}
    </Dialog>
  )
}
