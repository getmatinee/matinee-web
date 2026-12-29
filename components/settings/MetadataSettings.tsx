// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Metadata provider settings
'use client'

import { useCallback, useEffect, useState } from 'react'
import { FiSettings } from 'react-icons/fi'
import { api } from '@/lib/api'
import { isMaskedSecret } from '@/lib/maskedSecret'
import { useTranslation } from '@/lib/i18n'
import { useToast } from '@/lib/useToast'
import { useAutosave } from '@/lib/useAutosave'
import {
  METADATA_PROVIDERS,
  PROVIDER_GROUPS,
  PROVIDER_GROUP_LABEL_KEYS,
  groupPriority,
  keyStatusKind,
  orderGroup,
  type KeyStatusKind,
  type MetadataProvider,
} from '@/lib/metadataProviders'
import { useDragReorder } from '@/lib/useDragReorder'
import { useProviderLabel } from '@/lib/useProviderLabel'
import ProviderConfigModal, {
  SECRET_FIELDS,
  type MetadataSettingsData,
  type ProviderSecrets,
  type SecretField,
} from '@/components/settings/ProviderConfigModal'
import { KeyStatusCaption, ProviderRow } from '@/components/settings/ProviderRow'
import MetadataReviewModal from '@/components/settings/MetadataReviewModal'
import { SubHeading } from '@/components/ui/Typography'
import { SettingRow, SettingsSection } from '@/components/ui/Settings'
import { Alert } from '@/components/ui/Alert'
import { CheckboxField } from '@/components/ui/CheckboxField'
import { Button, IconButton } from '@/components/ui/Button'
import { Select } from '@/components/ui/Input'

type ProviderId = string
const NO_CONFIG_PROVIDERS = new Set(['musicbrainz', 'audible', 'storytel'])

const PRIORITY_DEBOUNCE_MS = 500

interface SaveWarning {
  provider: string
  reason: string
}

// The mask means keep, so it is dropped. An empty value stays, because the server clears a field only on an empty value
function unmaskedProviders(providers: ProviderSecrets): ProviderSecrets {
  const next = { ...providers }
  for (const field of SECRET_FIELDS) {
    if (isMaskedSecret(next[field])) next[field] = undefined
  }
  return next
}

// The providers that are on come first and in the order they are asked, and only they can be dragged
function ProviderGroupList({
  providers,
  enabledIds,
  statusOf,
  onPreview,
  onReorder,
  onToggle,
  onConfigure,
}: {
  providers: MetadataProvider[]
  enabledIds: ProviderId[]
  statusOf: (provider: ProviderId) => KeyStatusKind
  onPreview: (ordered: ProviderId[]) => void
  onReorder: (ordered: ProviderId[]) => void
  onToggle: (provider: ProviderId) => void
  onConfigure: (provider: ProviderId) => void
}) {
  const providerLabel = useProviderLabel()
  const drag = useDragReorder(enabledIds, (id) => id, onPreview, onReorder)
  const sorted = enabledIds.length > 1
  return (
    <ul>
      {providers.map(({ id }) => {
        const enabled = enabledIds.includes(id)
        const sortable = enabled && sorted
        return (
          <ProviderRow
            key={id}
            label={providerLabel(id)}
            status={statusOf(id)}
            enabled={enabled}
            sorted={sorted}
            dragging={drag.draggingId === id}
            drag={sortable ? drag.rowProps(id) : undefined}
            handle={sortable ? drag.handleProps(id) : undefined}
            onToggle={() => onToggle(id)}
            onConfigure={NO_CONFIG_PROVIDERS.has(id) ? undefined : () => onConfigure(id)}
          />
        )
      })}
    </ul>
  )
}

export default function MetadataSettings() {
  const { t } = useTranslation()
  const toast = useToast()
  const providerLabel = useProviderLabel()
  const [savedProviders, setSavedProviders] = useState<ProviderSecrets>({})
  const [pluginProviders, setPluginProviders] = useState<string[]>([])
  const [loading, setLoading] = useState(true)
  const [configProvider, setConfigProvider] = useState<ProviderId | null>(null)
  const [reviewOpen, setReviewOpen] = useState(false)
  const [unwritable, setUnwritable] = useState<string[]>([])

  const toastWarnings = (warnings: SaveWarning[] = []) => {
    for (const warning of warnings) {
      toast.warning('metadataSettings.providerDisabledNoKey', { provider: providerLabel(warning.provider) })
    }
  }

  // The update replaces the whole blob, and the answer skips the providers so a save cannot wipe a key being typed
  const saveMetadata = async (patch: Partial<MetadataSettingsData>) => {
    const { data: current } = await api.get('/settings/metadata')
    const providers = unmaskedProviders({ ...current.providers, ...patch.providers })
    const { data } = await api.put('/settings/metadata', { ...current, ...patch, providers })
    const { data: fresh } = await api.get('/settings/metadata')
    setSavedProviders(fresh.providers ?? {})
    toastWarnings(data?.warnings)
    setUnwritable(data?.unwritable_paths ?? [])
    return { provider_priority: fresh.provider_priority, providers_status: fresh.providers_status }
  }

  const { draft, reset, edit, commit, accept, flush } = useAutosave<MetadataSettingsData>({ save: saveMetadata })

  const fetchSettings = useCallback(async () => {
    try {
      const { data } = await api.get('/settings/metadata')
      reset(data)
      setSavedProviders(data.providers ?? {})
    } catch {
    } finally {
      setLoading(false)
    }
  }, [reset])

  useEffect(() => {
    void fetchSettings()
    api
      .get('/admin/plugins/extensions')
      .then(({ data }) => setPluginProviders(data.metadata_providers || []))
      .catch(() => {})
  }, [fetchSettings])

  const allProviders: MetadataProvider[] = [
    ...METADATA_PROVIDERS,
    ...pluginProviders.map((id) => ({ id, label: id, group: 'plugins' as const })),
  ]
  const priority = draft?.provider_priority ?? []

  const orderedProviders = () => {
    const enabled = priority
      .map((id) => allProviders.find((provider) => provider.id === id))
      .filter((provider): provider is MetadataProvider => Boolean(provider))
    const disabled = allProviders.filter((provider) => !priority.includes(provider.id))
    return [...enabled, ...disabled]
  }

  const knownPriority = () => priority.filter((id) => allProviders.some((known) => known.id === id))

  const toggleProvider = (provider: ProviderId) => {
    const current = knownPriority()
    const next = current.includes(provider) ? current.filter((id) => id !== provider) : [...current, provider]
    commit({ provider_priority: next.length > 0 ? next : ['local'] }, PRIORITY_DEBOUNCE_MS)
  }

  // Plugin providers are absent from the server's list and need no key
  const statusOf = (provider: ProviderId) =>
    keyStatusKind(draft?.providers_status?.find((entry) => entry.id === provider))

  const clearProviderSecret = (field: SecretField) => {
    if (draft) commit({ providers: { ...draft.providers, [field]: '' } })
  }

  // Blur already saved a typed key, so this only sends something when Escape cut the typing short
  const closeConfig = async () => {
    if (draft) commit({ providers: draft.providers })
    setConfigProvider(null)
    await flush()
    try {
      const { data } = await api.get('/settings/metadata')
      accept({ providers: data.providers, providers_status: data.providers_status })
      setSavedProviders(data.providers ?? {})
    } catch {}
  }

  if (loading) {
    return <p className="body-secondary">{t('metadataSettings.loading')}</p>
  }

  if (!draft) {
    return <p className="body-secondary">{t('metadataSettings.loadFailed')}</p>
  }

  return (
    <div className="space-y-6">
      <SettingsSection
        title={t('metadataSettings.defaultsSection')}
      >
        <SettingRow as="label" label={t('metadataSettings.storageMode')}>
          <Select value={draft.store_mode} onChange={(e) => commit({ store_mode: e.target.value })}>
            <option value="local">{t('metadataSettings.storageLocal')}</option>
            <option value="cache">{t('metadataSettings.storageCache')}</option>
          </Select>
        </SettingRow>
        {unwritable.length > 0 && (
          <Alert tone="warning">{t('metadataSettings.unwritablePaths', { paths: unwritable.join(', ') })}</Alert>
        )}
        <SettingRow as="label" label={t('metadataSettings.ratingProvider')}>
          <Select value={draft.rating_provider} onChange={(e) => commit({ rating_provider: e.target.value })}>
            <option value="imdb">IMDb</option>
            <option value="omdb">OMDb</option>
            <option value="tmdb">TMDB</option>
          </Select>
        </SettingRow>
        <SettingRow as="label" label={t('metadataSettings.matchStrictness')} hint={t('metadataSettings.matchStrictnessHint')}>
          <Select
            value={draft.match_strictness || 'normal'}
            onChange={(e) => commit({ match_strictness: e.target.value })}
          >
            <option value="strict">{t('metadataSettings.matchStrict')}</option>
            <option value="normal">{t('metadataSettings.matchNormal')}</option>
            <option value="lenient">{t('metadataSettings.matchLenient')}</option>
          </Select>
        </SettingRow>
        <SettingRow as="label"
          label={t('metadataSettings.certificationCountry')}
          hint={t('metadataSettings.certificationCountryHint')}
        >
          <Select
            value={draft.certification_country || 'DE'}
            onChange={(e) => commit({ certification_country: e.target.value })}
          >
            {['DE', 'CH', 'AT', 'US', 'GB', 'FR', 'IT', 'ES'].map((code) => (
              <option key={code} value={code}>
                {code}
              </option>
            ))}
          </Select>
        </SettingRow>
        <CheckboxField
          variant="row"
          className="py-4"
          label={t('metadataSettings.onlineTrailers')}
          description={t('metadataSettings.onlineTrailersHint')}
          checked={draft.online_trailers !== false}
          onChange={(e) => commit({ online_trailers: e.target.checked })}
        />
      </SettingsSection>

      <SettingsSection
        plain
        title={t('common.metadataProviders')}
        description={t('metadataSettings.providerPriorityHint')}
        actions={
          <Button variant="secondary" className="shrink-0" onClick={() => setReviewOpen(true)}>
            {t('metadataReview.title')}
          </Button>
        }
      >
        {PROVIDER_GROUPS.map((group) => {
          const providers = orderedProviders().filter((provider) => provider.group === group)
          if (providers.length === 0) return null
          return (
            <div key={group} className="py-3">
              <SubHeading className="mb-1">{t(PROVIDER_GROUP_LABEL_KEYS[group])}</SubHeading>
              <ProviderGroupList
                providers={providers}
                enabledIds={groupPriority(priority, allProviders, providers[0].id)}
                statusOf={statusOf}
                onPreview={(ordered) => edit({ provider_priority: orderGroup(knownPriority(), ordered) })}
                onReorder={(ordered) => commit({ provider_priority: orderGroup(knownPriority(), ordered) }, PRIORITY_DEBOUNCE_MS)}
                onToggle={toggleProvider}
                onConfigure={setConfigProvider}
              />
            </div>
          )
        })}
      </SettingsSection>

      <SettingsSection title={t('metadataSettings.artworkSources')} description={t('metadataSettings.artworkSourcesHint')}>
        <SettingRow
          label="fanart.tv"
          hint={
            <>
              <KeyStatusCaption kind={statusOf('fanarttv')} />
              <span className="block">{t('metadataSettings.fanarttvHint')}</span>
            </>
          }
        >
          <IconButton
            size="sm"
            onClick={() => setConfigProvider('fanarttv')}
            title={t('metadataSettings.configureProvider', { provider: 'fanart.tv' })}
          >
            <FiSettings className="w-4 h-4" />
          </IconButton>
        </SettingRow>
      </SettingsSection>

      <ProviderConfigModal
        provider={configProvider}
        providerLabel={configProvider ? providerLabel(configProvider) : ''}
        onClose={() => void closeConfig()}
        settings={draft}
        savedProviders={savedProviders}
        onEdit={edit}
        onCommit={commit}
        onClearSecret={clearProviderSecret}
      />
      <MetadataReviewModal open={reviewOpen} onClose={() => setReviewOpen(false)} />
    </div>
  )
}
