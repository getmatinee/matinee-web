// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Admin modal for editing an existing library, from its folders to provider priority and the scanner

'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import { api } from '@/lib/api'
import { getApiErrorMessage } from '@/lib/apiError'
import { libraryStatsText, type LibraryStats } from '@/lib/libraryStats'
import { isAudioLibrary } from '@/lib/mediaTypes'
import { useTranslation } from '@/lib/i18n'
import { useToast } from '@/lib/useToast'
import { Button } from '@/components/ui/Button'
import { Input, Select } from '@/components/ui/Input'
import { CheckboxField } from '@/components/ui/CheckboxField'
import { useMinBusy } from '@/lib/useMinBusy'
import { SettingRow } from '@/components/ui/Settings'
import { ActionRow, PagedDialog, RowGroup } from '@/components/ui/PagedDialog'
import FolderFields from './FolderFields'
import { useConfirm } from '@/contexts/ConfirmContext'
import { formatBytes } from '@/lib/format'
import { libraryLanguageCodes } from '@/lib/libraryLanguages'
import MetadataReviewModal from '@/components/settings/MetadataReviewModal'
import { ProviderRow } from '@/components/settings/ProviderRow'
import { languageNameIn } from '@/lib/languageNames'
import { METADATA_PROVIDERS, defaultProviderPriority, orderGroup } from '@/lib/metadataProviders'
import { useDragReorder } from '@/lib/useDragReorder'
import { useProviderLabel } from '@/lib/useProviderLabel'
import { libraryFlag, showsInContinue } from '@/lib/librarySettings'

type MaintenanceMode = 'refresh' | 'reset' | 'nfo'

const QUEUED_TOAST: Record<MaintenanceMode, string> = {
  refresh: 'toast.metadataRefreshQueued',
  reset: 'toast.metadataResetQueued',
  nfo: 'toast.nfoQueued',
}

interface LibraryPath {
  path: string
  priority?: number
}

interface LibrarySettingsModalProps {
  open: boolean
  library: any | null
  onClose: () => void
  onSaved: () => void
}

function defaultTrickplayEnabled(libraryType: string) {
  return libraryType === 'movie' || libraryType === 'tv' || libraryType === 'documentary'
}

export default function LibrarySettingsModal({ open, library, onClose, onSaved }: LibrarySettingsModalProps) {
  const { t, languageTag } = useTranslation()
  const providerLabel = useProviderLabel()
  const toast = useToast()
  const confirm = useConfirm()
  const [saving, setSaving] = useState(false)
  const [page, setPage] = useState('general')
  const [stats, setStats] = useState<LibraryStats | null>(null)
  const [name, setName] = useState('')
  const [language, setLanguage] = useState('en-US')
  const [paths, setPaths] = useState<string[]>([''])
  const [showRecentlyAdded, setShowRecentlyAdded] = useState(true)
  const [showInContinue, setShowInContinue] = useState(true)
  const [trickplayEnabled, setTrickplayEnabled] = useState(false)
  const [groupBookSeries, setGroupBookSeries] = useState(true)
  const [detectChanges, setDetectChanges] = useState(true)
  const [lookupsEnabled, setLookupsEnabled] = useState(true)
  const [providerPriority, setProviderPriority] = useState<string[]>([])
  const [scanner, setScanner] = useState('matinee-default')
  const [pluginProviders, setPluginProviders] = useState<string[]>([])
  const [pluginScanners, setPluginScanners] = useState<string[]>([])
  const [maintenanceMode, setMaintenanceMode] = useState<MaintenanceMode>('refresh')
  const [preview, setPreview] = useState(false)
  const [reidentify, setReidentify] = useState(false)
  const maintenanceBusy = useMinBusy()
  const libraryType = library?.library_type || 'movie'
  const fromPlugin = Boolean(library?.plugin_id)
  const usesProviders = libraryType !== 'other' && !fromPlugin
  const showScannerPicker = !fromPlugin && (pluginScanners.length > 0 || scanner !== 'matinee-default')
  const initKeyRef = useRef<string | null>(null)
  useEffect(() => {
    if (!open || !library) {
      initKeyRef.current = null
      return
    }
    if (initKeyRef.current === library.id) return
    initKeyRef.current = library.id
    const advanced = library.advanced_settings || {}
    const metadata = library.metadata_settings || {}
    const pathValues = (library.paths || [])
      .sort((a: LibraryPath, b: LibraryPath) => (a.priority ?? 0) - (b.priority ?? 0))
      .map((p: LibraryPath | string) => (typeof p === 'string' ? p : p.path))
      .filter(Boolean)

    setName(library.name || '')
    setLanguage(library.language || 'en-US')
    setScanner(library.scanner || 'matinee-default')
    setMaintenanceMode('refresh')
    setReidentify(false)
    setPreview(false)
    setPage('general')
    setStats(null)
    api
      .get(`/libraries/${library.id}/stats`, { noCache: true })
      .then(({ data }) => setStats(data))
      .catch(() => setStats(null))
    api
      .get('/admin/plugins/extensions')
      .then(({ data }) => {
        setPluginProviders(data.metadata_providers || [])
        setPluginScanners(data.scanners || [])
      })
      .catch(() => {
        setPluginProviders([])
        setPluginScanners([])
      })
    setPaths(pathValues.length > 0 ? pathValues : [''])
    setShowRecentlyAdded(libraryFlag(advanced, 'show_recently_added', true))
    setShowInContinue(showsInContinue(library))
    setTrickplayEnabled(libraryFlag(advanced, 'trickplay_enabled', !library.plugin_id && defaultTrickplayEnabled(library.library_type)))
    setGroupBookSeries(libraryFlag(advanced, 'group_book_series', true))
    setDetectChanges(libraryFlag(advanced, 'change_detection', true))
    setLookupsEnabled(metadata.lookups_enabled !== false)
    setProviderPriority(
      Array.isArray(metadata.provider_priority) && metadata.provider_priority.length > 0
        ? metadata.provider_priority
        : defaultProviderPriority(library.library_type),
    )
  }, [open, library])

  const allProviderOptions = useMemo(() => {
    const applicable = defaultProviderPriority(library?.library_type || '')
    const builtin = METADATA_PROVIDERS.filter((p) => applicable.includes(p.id))
    const isMusicKind = isAudioLibrary(library?.library_type)
    const plugins = isMusicKind ? [] : pluginProviders.map((id) => ({ id, label: t('librarySettings.pluginLabel', { id }) }))
    return [...builtin, ...plugins]
  }, [pluginProviders, t, library])

  const activeProviders = useMemo(
    () => providerPriority.filter((id) => allProviderOptions.some((p) => p.id === id)),
    [providerPriority, allProviderOptions],
  )
  const inactiveProviders = allProviderOptions.map((provider) => provider.id).filter((id) => !activeProviders.includes(id))
  const orderProviders = (ordered: string[]) => setProviderPriority((prev) => orderGroup(prev, ordered))
  const providerDrag = useDragReorder(activeProviders, (id) => id, orderProviders, orderProviders)

  if (!open || !library) return null

  const runMaintenance = async (mode: MaintenanceMode) => {
    if (!library || maintenanceBusy.busy) return
    if (mode === 'reset') {
      const resetting = await confirm({
        title: t(reidentify ? 'refreshMetadata.reidentify' : 'refreshMetadata.resetTitle'),
        message: t(reidentify ? 'refreshMetadata.reidentifyHint' : 'refreshMetadata.resetWarning'),
        confirmLabel: t('common.start'),
        tone: 'danger',
      })
      if (!resetting) return
    }
    setMaintenanceMode(mode)
    void maintenanceBusy.run(async () => {
      try {
        const { data } = await api.post(`/libraries/${library.id}/refresh-metadata`, {
          mode,
          reidentify: mode === 'reset' && reidentify,
        })
        toast.success(data?.already_queued ? 'toast.metadataRefreshAlreadyQueued' : QUEUED_TOAST[mode])
      } catch (err) {
        const refused = mode === 'nfo' && (err as { response?: { status?: number } })?.response?.status === 400
        toast.error(refused ? 'toast.nfoOff' : 'toast.metadataRefreshFailed')
      }
    })
  }

  const toggleProvider = (id: string) => {
    setProviderPriority((prev) => {
      if (prev.includes(id)) return prev.filter((provider) => provider !== id)
      return [...prev, id]
    })
  }

  const save = async () => {
    const cleanPaths = paths.map((path) => path.trim()).filter(Boolean)
    if (!fromPlugin && (!name.trim() || cleanPaths.length === 0)) {
      toast.error('librarySettings.nameAndPathRequired')
      return
    }

    const previews = stats?.trickplay
    if (previews?.enabled && !trickplayEnabled && previews.ready > 0) {
      const removing = await confirm({
        title: t('librarySettings.trickplayOffTitle'),
        message: t('librarySettings.trickplayOffMessage', {
          count: new Intl.NumberFormat(languageTag).format(previews.ready),
          size: formatBytes(previews.bytes),
        }),
        confirmLabel: t('librarySettings.trickplayOffConfirm'),
        tone: 'danger',
      })
      if (!removing) return
    }

    setSaving(true)
    try {
      await api.patch(`/libraries/${library.id}`, {
        name: name.trim(),
        library_type: library.library_type,
        language,
        scanner: scanner || 'matinee-default',
        paths: cleanPaths,
        advanced_settings: {
          ...(library.advanced_settings || {}),
          show_recently_added: showRecentlyAdded,
          show_in_continue: showInContinue,
          trickplay_enabled: trickplayEnabled,
          group_book_series: groupBookSeries,
          change_detection: detectChanges,
        },
        metadata_settings: {
          provider_priority: activeProviders,
          lookups_enabled: lookupsEnabled,
        },
      })
      toast.success('toast.libraryUpdated')
      window.dispatchEvent(new CustomEvent('libraryChanged'))
      onSaved()
      onClose()
    } catch (err) {
      toast.errorMessage(getApiErrorMessage(err, t('toast.librarySaveFailed'), t))
    } finally {
      setSaving(false)
    }
  }

  const number = new Intl.NumberFormat(languageTag)
  const trickplay = stats?.trickplay
  const pages = [
    { id: 'general', label: t('settingsTabs.general') },
    { id: 'scanning', label: t('librarySettings.whenScanning') },
    ...(usesProviders ? [{ id: 'metadata', label: t('settingsTabs.metadata') }] : []),
    ...(fromPlugin ? [] : [{ id: 'maintenance', label: t('refreshMetadata.title') }]),
  ]
  const start = (mode: MaintenanceMode, danger = false) => (
    <Button
      variant={danger ? 'danger' : 'secondary'}
      size="sm"
      disabled={maintenanceBusy.busy}
      loading={maintenanceBusy.busy && maintenanceMode === mode}
      onClick={() => void runMaintenance(mode)}
    >
      {t('common.start')}
    </Button>
  )

  return (
    <>
      <PagedDialog
        open={open}
        onClose={onClose}
        title={library.name}
        pages={pages}
        page={page}
        onPage={setPage}
        className="sm:h-[min(36rem,84vh)]"
        footer={
          <>
            <span className="caption mr-auto">{stats ? libraryStatsText(t, libraryType, stats, languageTag) : t('common.loading')}</span>
            <Button variant="ghost" onClick={onClose}>
              {t('common.cancel')}
            </Button>
            <Button variant="primary" onClick={save} disabled={saving}>
              {t('common.save')}
            </Button>
          </>
        }
      >
        {page === 'general' && (
          <>
            {fromPlugin && (
              <p className="body-secondary pb-4">
                {t(library.plugin_active ? 'librarySettings.fromPlugin' : 'librarySettings.fromMissingPlugin', { name: library.plugin_id })}
                {library.plugin_active && (
                  <>
                    {' '}
                    <Link
                      href="/settings/plugins"
                      onClick={onClose}
                      className="underline decoration-line-strong underline-offset-4 hover:text-primary-300"
                    >
                      {t('librarySettings.pluginSettings')}
                    </Link>
                  </>
                )}
              </p>
            )}
            <RowGroup>
              {!fromPlugin && (
                <SettingRow as="label" compact label={t('common.name')}>
                  <Input value={name} onChange={(e) => setName(e.target.value)} />
                </SettingRow>
              )}
              <SettingRow
                as="label"
                compact
                label={t('common.language')}
                hint={usesProviders ? t('librarySettings.languageHint') : undefined}
              >
                <Select value={language} onChange={(e) => setLanguage(e.target.value)}>
                  {libraryLanguageCodes(language).map((code) => (
                    <option key={code} value={code}>
                      {languageNameIn(code, languageTag)}
                    </option>
                  ))}
                </Select>
              </SettingRow>
            </RowGroup>
            {!fromPlugin && (
              <RowGroup title={t('librarySettings.folders')}>
                <div className="pt-3">
                  <FolderFields paths={paths} onChange={setPaths} />
                </div>
              </RowGroup>
            )}
            <RowGroup title={t('librarySettings.onHome')}>
              <CheckboxField
                variant="row"
                className="py-3"
                label={t('librarySettings.showRecentlyAdded')}
                checked={showRecentlyAdded}
                onChange={(e) => setShowRecentlyAdded(e.target.checked)}
              />
              <CheckboxField
                variant="row"
                className="py-3"
                label={t('librarySettings.showInContinue')}
                description={libraryType === 'music' ? t('librarySettings.showInContinueMusicDesc') : undefined}
                checked={showInContinue}
                onChange={(e) => setShowInContinue(e.target.checked)}
              />
            </RowGroup>
          </>
        )}
        {page === 'scanning' && (
          <RowGroup>
            <CheckboxField
              variant="row"
              className="py-3"
              label={t(fromPlugin ? 'librarySettings.pluginChanges' : 'librarySettings.changeDetection')}
              description={t(fromPlugin ? 'librarySettings.pluginChangesDesc' : 'librarySettings.changeDetectionDesc')}
              checked={detectChanges}
              onChange={(e) => setDetectChanges(e.target.checked)}
            />
            {!isAudioLibrary(libraryType) && (
              <CheckboxField
                variant="row"
                className="py-3"
                label={t('librarySettings.trickplay')}
                description={
                  <>
                    {t(fromPlugin ? 'librarySettings.pluginTrickplayDesc' : 'librarySettings.trickplayDesc')}
                    {trickplay?.enabled &&
                      ` ${t('librarySettings.trickplayProgress', { ready: number.format(trickplay.ready), eligible: number.format(trickplay.eligible), size: formatBytes(trickplay.bytes) })}`}
                  </>
                }
                checked={trickplayEnabled}
                onChange={(e) => setTrickplayEnabled(e.target.checked)}
              />
            )}
            {libraryType === 'audiobooks' && (
              <CheckboxField
                variant="row"
                className="py-3"
                label={t('librarySettings.groupBookSeries')}
                description={t('librarySettings.groupBookSeriesDesc')}
                checked={groupBookSeries}
                onChange={(e) => setGroupBookSeries(e.target.checked)}
              />
            )}
            {showScannerPicker && (
              <SettingRow as="label" compact label={t('librarySettings.scanner')} hint={t('librarySettings.scannerDesc')}>
                <Select value={scanner} onChange={(e) => setScanner(e.target.value)}>
                  <option value="matinee-default">{t('librarySettings.scannerDefault')}</option>
                  {pluginScanners.map((id) => (
                    <option key={id} value={id}>
                      {t('librarySettings.pluginLabel', { id })}
                    </option>
                  ))}
                  {scanner !== 'matinee-default' && !pluginScanners.includes(scanner) && (
                    <option value={scanner}>{t('librarySettings.missingLabel', { id: scanner })}</option>
                  )}
                </Select>
              </SettingRow>
            )}
          </RowGroup>
        )}
        {page === 'metadata' && (
          <>
            <RowGroup>
              <CheckboxField
                variant="row"
                className="py-3"
                label={t('librarySettings.metadataLookups')}
                description={t('librarySettings.metadataLookupsDesc')}
                checked={lookupsEnabled}
                onChange={(e) => setLookupsEnabled(e.target.checked)}
              />
            </RowGroup>
            {lookupsEnabled && (
              <RowGroup title={t('common.metadataProviders')} hint={t('librarySettings.metadataProvidersDesc')}>
                <ul className="pt-2">
                  {[...activeProviders, ...inactiveProviders].map((id) => {
                    const enabled = activeProviders.includes(id)
                    const sorted = activeProviders.length > 1
                    const sortable = enabled && sorted
                    return (
                      <ProviderRow
                        key={id}
                        label={providerLabel(id)}
                        enabled={enabled}
                        sorted={sorted}
                        dragging={providerDrag.draggingId === id}
                        drag={sortable ? providerDrag.rowProps(id) : undefined}
                        handle={sortable ? providerDrag.handleProps(id) : undefined}
                        onToggle={() => toggleProvider(id)}
                      />
                    )
                  })}
                </ul>
              </RowGroup>
            )}
          </>
        )}
        {page === 'maintenance' && (
          <RowGroup>
            <ActionRow label={t('refreshMetadata.refreshTitle')} hint={t('refreshMetadata.refreshDesc')}>
              {start('refresh')}
            </ActionRow>
            <ActionRow label={t('refreshMetadata.nfoTitle')} hint={t('refreshMetadata.nfoDesc')}>
              {start('nfo')}
            </ActionRow>
            <div className="pb-3">
              <ActionRow label={t('refreshMetadata.resetTitle')} hint={t('refreshMetadata.resetDesc')}>
                {start('reset', true)}
              </ActionRow>
              <CheckboxField
                label={t('refreshMetadata.reidentify')}
                description={t('refreshMetadata.reidentifyDesc')}
                checked={reidentify}
                onChange={(e) => setReidentify(e.target.checked)}
              />
              {reidentify && (
                <Button variant="secondary" size="sm" className="mt-3" onClick={() => setPreview(true)}>
                  {t('metadataReview.preview')}
                </Button>
              )}
            </div>
          </RowGroup>
        )}
      </PagedDialog>
      {open && preview && library?.id && <MetadataReviewModal open previewLibraryId={library.id} onClose={() => setPreview(false)} />}
    </>
  )
}
