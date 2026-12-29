// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Plugins settings tab with the installed plugins, the catalog and the user's own registries
'use client'

import { useCallback, useEffect, useState } from 'react'
import { FiRefreshCw, FiSettings, FiTrash2 } from 'react-icons/fi'
import { api } from '@/lib/api'
import { useConfirm } from '@/contexts/ConfirmContext'
import { useTranslation } from '@/lib/i18n'
import { useToast } from '@/lib/useToast'
import { useMinBusySet } from '@/lib/useMinBusy'
import { apiErrorStatus, getApiErrorMessage } from '@/lib/apiError'
import { SettingRow, SettingsSection } from '@/components/ui/Settings'
import { Button, IconButton } from '@/components/ui/Button'
import { Input, Select } from '@/components/ui/Input'
import { Badge } from '@/components/ui/Badge'
import { MoreMenu } from '@/components/ui/MoreMenu'
import { Alert } from '@/components/ui/Alert'
import { PluginRow } from '@/components/settings/PluginRow'
import { PluginConfigModal, type InstalledPlugin } from '@/components/settings/PluginConfigModal'
import { useScopeLabels } from '@/components/settings/PluginScopes'

interface CatalogPlugin {
  id: string
  name: string
  description?: string
  author?: string
  homepage?: string
  icon?: string
  scopes?: string[]
  registry_url: string
  registry_name: string
  latest_version: string
  installed_version?: string
  update_available: boolean
}

interface RegistryRow {
  id: string
  url: string
  name: string
}

export default function PluginsSettingsPage() {
  const { t } = useTranslation()
  const { label: scopeLabel } = useScopeLabels()
  const confirm = useConfirm()
  const toast = useToast()
  const [installed, setInstalled] = useState<InstalledPlugin[]>([])
  const [catalog, setCatalog] = useState<CatalogPlugin[]>([])
  const [loaded, setLoaded] = useState({ installed: false, catalog: false })
  const [catalogErrors, setCatalogErrors] = useState<string[]>([])
  const [registries, setRegistries] = useState<RegistryRow[]>([])
  const [loadErrors, setLoadErrors] = useState<{ installed?: string; catalog?: string; registries?: string }>({})
  const [channel, setChannel] = useState('stable')
  const [newRegistry, setNewRegistry] = useState('')
  const { isBusy, run } = useMinBusySet()
  const [configPlugin, setConfigPlugin] = useState<InstalledPlugin | null>(null)

  const failLoad = useCallback(
    (section: 'installed' | 'catalog' | 'registries') => (error: unknown) =>
      setLoadErrors((prev) => ({ ...prev, [section]: getApiErrorMessage(error, t('common.error')) })),
    [t],
  )
  const loadInstalled = useCallback(
    () =>
      api
        .get('/admin/plugins')
        .then(({ data }) => {
          const plugins: InstalledPlugin[] = data.plugins || []
          setInstalled(plugins)
          // The open config dialog reads its masks from this row, so it follows the reload
          setConfigPlugin((current) => (current && plugins.find((p) => p.plugin_id === current.plugin_id)) || current)
          setLoadErrors((prev) => ({ ...prev, installed: undefined }))
        })
        .catch(failLoad('installed'))
        .finally(() => setLoaded((prev) => ({ ...prev, installed: true }))),
    [failLoad],
  )
  const loadCatalog = useCallback(
    (force?: boolean) =>
      api
        .get('/admin/plugins/catalog', force ? { noCache: true } : undefined)
        .then(({ data }) => {
          setCatalog(data.plugins || [])
          setCatalogErrors(data.errors || [])
          setChannel(data.channel || 'stable')
          setLoadErrors((prev) => ({ ...prev, catalog: undefined }))
        })
        .catch(failLoad('catalog'))
        .finally(() => setLoaded((prev) => ({ ...prev, catalog: true }))),
    [failLoad],
  )
  const loadRegistries = useCallback(
    () =>
      api
        .get('/admin/plugins/registries')
        .then(({ data }) => {
          setRegistries(data.registries || [])
          setLoadErrors((prev) => ({ ...prev, registries: undefined }))
        })
        .catch(failLoad('registries')),
    [failLoad],
  )

  useEffect(() => {
    loadInstalled()
    loadCatalog()
    loadRegistries()
  }, [loadInstalled, loadCatalog, loadRegistries])

  const refreshAll = () => Promise.all([loadInstalled(), loadCatalog()])

  const installPlugin = async (plugin: CatalogPlugin) => {
    const scopes = (plugin.scopes || []).map(scopeLabel).join(', ') || '-'
    if (!(await confirm({ title: t('plugins.installConfirm', { name: plugin.name, version: plugin.latest_version }), message: t('plugins.installConfirmHint', { scopes }), tone: 'primary' }))) return
    await run(plugin.id, async () => {
      try {
        // The server answers 200 with load_error when the plugin installed but could not start
        const { data } = await api.post('/admin/plugins/install', {
          registry_url: plugin.registry_url,
          plugin_id: plugin.id,
          scopes: plugin.scopes || [],
        })
        if (data?.load_error) toast.errorMessage(String(data.load_error))
        await refreshAll()
      } catch (error) {
        toast.errorMessage(getApiErrorMessage(error, t('plugins.installFailed'), t))
        // The registry changed the scopes since the catalog loaded, so the next attempt shows the new list
        if (apiErrorStatus(error) === 409) void loadCatalog(true)
      }
    })
  }

  const togglePlugin = async (plugin: InstalledPlugin) => {
    await run(plugin.plugin_id, async () => {
      try {
        const { data } = await api.post(`/admin/plugins/${plugin.plugin_id}/${plugin.enabled ? 'disable' : 'enable'}`)
        if (data?.load_error) toast.errorMessage(String(data.load_error))
        await loadInstalled()
      } catch {
        toast.error('common.saveFailed')
      }
    })
  }

  const removePlugin = async (plugin: InstalledPlugin) => {
    if (!(await confirm({ title: t('plugins.removeConfirm', { name: plugin.name }), message: t('plugins.removeConfirmHint'), confirmLabel: t('common.remove'), tone: 'danger' }))) return
    await run(plugin.plugin_id, async () => {
      try {
        await api.delete(`/admin/plugins/${plugin.plugin_id}`)
        await refreshAll()
      } catch {
        toast.error('common.saveFailed')
      }
    })
  }

  const addRegistry = async () => {
    const url = newRegistry.trim()
    if (!url) return
    await run('registry', async () => {
      try {
        await api.post('/admin/plugins/registries', { url })
        setNewRegistry('')
        await Promise.all([loadRegistries(), loadCatalog()])
      } catch (error) {
        toast.errorMessage(getApiErrorMessage(error, t('common.saveFailed')))
      }
    })
  }

  const removeRegistry = async (registry: RegistryRow) => {
    await api.delete(`/admin/plugins/registries/${registry.id}`).catch(() => {})
    await Promise.all([loadRegistries(), loadCatalog()])
  }

  const changeCatalogChannel = async (next: string) => {
    await run('registry', async () => {
      try {
        await api.patch('/admin/plugins/catalog', { channel: next })
        await loadCatalog(true)
      } catch (error) {
        toast.errorMessage(getApiErrorMessage(error, t('common.saveFailed')))
      }
    })
  }

  return (
    <>
      <SettingsSection plain title={t('plugins.installedTitle')}>
        {loadErrors.installed ? (
          <Alert tone="danger">{loadErrors.installed}</Alert>
        ) : !loaded.installed ? (
          <p className="body-secondary">{t('common.loading')}</p>
        ) : installed.length === 0 ? (
          <p className="body-secondary">{t('plugins.noneInstalled')}</p>
        ) : (
          <ul>
            {installed.map((plugin) => {
              const catalogEntry = catalog.find((c) => c.id === plugin.plugin_id)
              const updateEntry = catalogEntry?.update_available ? catalogEntry : undefined
              const failed = plugin.enabled && plugin.status.state === 'error'
              return (
                <PluginRow
                  key={plugin.plugin_id}
                  icon={plugin.manifest.icon_url}
                  name={plugin.name}
                  version={plugin.version}
                  author={plugin.manifest.author}
                  description={plugin.manifest.description}
                  error={plugin.status.state === 'error' ? plugin.status.last_error : undefined}
                  scopes={plugin.manifest.scopes}
                  homepage={plugin.manifest.homepage}
                  muted={!plugin.enabled}
                  badges={
                    <>
                      {updateEntry && (
                        <Badge tone="warning">{t('plugins.updateAvailable', { version: updateEntry.latest_version })}</Badge>
                      )}
                      {failed && <Badge tone="danger">{t('plugins.statusError')}</Badge>}
                    </>
                  }
                >
                  {updateEntry && (
                    <Button variant="primary" size="sm" onClick={() => installPlugin(updateEntry)} loading={isBusy(updateEntry.id)}>
                      {t('plugins.update')}
                    </Button>
                  )}
                  <Button variant="ghost" size="sm" onClick={() => togglePlugin(plugin)} loading={isBusy(plugin.plugin_id)}>
                    {plugin.enabled ? t('plugins.disable') : t('plugins.enable')}
                  </Button>
                  <IconButton size="sm" onClick={() => setConfigPlugin(plugin)} title={t('plugins.configure')}>
                    <FiSettings className="w-4 h-4" />
                  </IconButton>
                  <MoreMenu
                    size="sm"
                    actions={[{ label: t('common.remove'), tone: 'danger', onSelect: () => removePlugin(plugin) }]}
                  />
                </PluginRow>
              )
            })}
          </ul>
        )}
      </SettingsSection>

      <SettingsSection
        plain
        title={t('plugins.catalogTitle')}
        actions={
          <div className="flex items-center gap-2">
            <Select
              fullWidth={false}
              value={channel}
              onChange={(e) => changeCatalogChannel(e.target.value)}
              disabled={isBusy('registry')}
              className="text-sm"
              aria-label={t('plugins.channel')}
            >
              <option value="stable">{t('plugins.channelStable')}</option>
              <option value="development">{t('plugins.channelDevelopment')}</option>
            </Select>
            <IconButton
              variant="secondary"
              size="md"
              loading={isBusy('catalog')}
              onClick={() => void run('catalog', () => loadCatalog(true))}
              title={t('common.refresh')}
            >
              <FiRefreshCw className="w-4 h-4" />
            </IconButton>
          </div>
        }
      >
        <div className="space-y-4">
          {catalogErrors.length > 0 && (
            <Alert tone="warning" className="space-y-1">
              {catalogErrors.map((err) => (
                <p key={err}>{err}</p>
              ))}
            </Alert>
          )}
          {loadErrors.catalog ? (
            <Alert tone="danger">{loadErrors.catalog}</Alert>
          ) : !loaded.catalog ? (
            <p className="body-secondary">{t('common.loading')}</p>
          ) : catalog.length === 0 ? (
            <p className="body-secondary">{t('plugins.catalogEmpty')}</p>
          ) : (
            <ul>
              {catalog.map((plugin) => {
                const current = Boolean(plugin.installed_version) && !plugin.update_available
                return (
                  <PluginRow
                    key={plugin.id}
                    icon={plugin.icon}
                    name={plugin.name}
                    version={plugin.latest_version}
                    author={plugin.author}
                    description={plugin.description}
                    scopes={plugin.scopes}
                    homepage={plugin.homepage}
                    badges={
                      current ? (
                        <Badge>{t('plugins.installed')}</Badge>
                      ) : plugin.update_available ? (
                        <Badge tone="warning">{t('plugins.updateAvailable', { version: plugin.latest_version })}</Badge>
                      ) : undefined
                    }
                  >
                    {!current && (
                      <Button variant="primary" size="sm" onClick={() => installPlugin(plugin)} loading={isBusy(plugin.id)}>
                        {plugin.update_available ? t('plugins.update') : t('plugins.install')}
                      </Button>
                    )}
                  </PluginRow>
                )
              })}
            </ul>
          )}
        </div>
      </SettingsSection>

      <SettingsSection title={t('plugins.registriesTitle')} description={t('plugins.registriesHint')}>
        <SettingRow layout="stacked" label={t('plugins.addRegistry')}>
          <Input
            fullWidth={false}
            value={newRegistry}
            onChange={(e) => setNewRegistry(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') void addRegistry()
            }}
            placeholder={t('plugins.registryPlaceholder')}
            className="flex-1 text-sm"
          />
          <Button variant="secondary" onClick={addRegistry} loading={isBusy('registry')} disabled={!newRegistry.trim()}>
            {t('common.add')}
          </Button>
        </SettingRow>
        {loadErrors.registries ? (
          <div className="py-4">
            <Alert tone="danger">{loadErrors.registries}</Alert>
          </div>
        ) : registries.length === 0 ? (
          <p className="caption py-4">{t('plugins.noRegistries')}</p>
        ) : (
          <ul>
            {registries.map((registry) => (
              <li key={registry.id} className="tile flex items-center gap-3">
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium truncate">{registry.name || registry.url}</p>
                  {registry.name && <p className="caption truncate">{registry.url}</p>}
                </div>
                <IconButton size="sm" variant="danger" onClick={() => removeRegistry(registry)} title={t('common.delete')}>
                  <FiTrash2 className="w-4 h-4" />
                </IconButton>
              </li>
            ))}
          </ul>
        )}
      </SettingsSection>

      {configPlugin && (
        <PluginConfigModal
          plugin={configPlugin}
          onClose={() => setConfigPlugin(null)}
          onRefresh={loadInstalled}
        />
      )}
    </>
  )
}
