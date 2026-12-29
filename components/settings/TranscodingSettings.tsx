// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Transcoding settings for stream quality, hardware acceleration, the preview interval and the cache budgets
'use client'

import { useCallback, useEffect, useState } from 'react'
import { api } from '@/lib/api'
import { useTranslation } from '@/lib/i18n'
import { clampNumberInput } from '@/lib/numberRange'
import { blurOnEnter, useAutosave } from '@/lib/useAutosave'
import { saveServerSettings } from '@/lib/serverSettings'
import { formatBytes } from '@/lib/format'
import { SettingRow, SettingsSection } from '@/components/ui/Settings'
import { Alert } from '@/components/ui/Alert'
import { Button } from '@/components/ui/Button'
import { Input, Select } from '@/components/ui/Input'
import { CheckboxField } from '@/components/ui/CheckboxField'

interface TranscodingSettingsData {
  trickplay_interval: number
  segment_duration: number
  max_remote_height: number
  max_remote_bitrate_kbps: number
  direct_play_bitrate_cap: boolean
  subtitle_burn_in: boolean
  hw_accel_override: string
  software_preset: string
  hls_cache_max_gb: number
  trickplay_cache_max_gb: number
  download_cache_max_gb: number
}

const CACHE_BUDGETS = [
  { field: 'hls_cache_max_gb', labelKey: 'transcoding.hlsCacheBudget', hintKey: 'transcoding.hlsCacheBudgetHint' },
  { field: 'trickplay_cache_max_gb', labelKey: 'transcoding.trickplayCacheBudget', hintKey: 'transcoding.trickplayCacheBudgetHint' },
  { field: 'download_cache_max_gb', labelKey: 'transcoding.downloadCacheBudget', hintKey: 'transcoding.downloadCacheBudgetHint' },
] as const

interface Capabilities {
  backend: string
  summary: string
  available?: Record<string, boolean>
  reasons?: Record<string, string>
  devices?: string[]
}

type CacheUsage = Record<'hls_bytes' | 'trickplay_bytes' | 'download_bytes', number>

const USAGE_FIELDS: Record<(typeof CACHE_BUDGETS)[number]['field'], keyof CacheUsage> = {
  hls_cache_max_gb: 'hls_bytes',
  trickplay_cache_max_gb: 'trickplay_bytes',
  download_cache_max_gb: 'download_bytes',
}

const HEIGHT_OPTIONS = [480, 720, 1080, 2160]
const PREVIEW_INTERVALS = [10, 5]
const PRESET_OPTIONS = ['auto', 'medium', 'fast', 'faster', 'veryfast', 'superfast'] as const

const HW_OPTIONS = [
  { value: 'auto', labelKey: 'transcoding.hwAuto' },
  { value: 'software', labelKey: 'transcoding.hwSoftware' },
  { value: 'nvenc', label: 'NVIDIA NVENC' },
  { value: 'qsv', label: 'Intel Quick Sync' },
  { value: 'vaapi', label: 'VAAPI' },
] as const

const ENCODER_KEYS: Record<string, string> = {
  nvenc: 'transcoding.encoder.nvidia',
  qsv: 'transcoding.encoder.intel',
  vaapi: 'transcoding.encoder.vaapi',
  none: 'transcoding.encoder.software',
}

export default function TranscodingSettings() {
  const { t } = useTranslation()
  const [caps, setCaps] = useState<Capabilities | null>(null)
  const [usage, setUsage] = useState<CacheUsage | null>(null)
  const [loadFailed, setLoadFailed] = useState(false)
  const { draft, reset, edit, commit } = useAutosave<TranscodingSettingsData>({ save: (patch) => saveServerSettings('/settings/transcoding', patch) })

  const load = useCallback(() => {
    setLoadFailed(false)
    Promise.all([api.get('/settings/transcoding'), api.get('/settings/transcoding/capabilities')])
      .then(([settingsRes, capsRes]) => {
        reset(settingsRes.data)
        setCaps(capsRes.data)
      })
      .catch(() => setLoadFailed(true))
    // The figures only annotate the budgets, so a failed read leaves them out rather than failing the page
    api
      .get('/settings/transcoding/caches', { noCache: true })
      .then(({ data }) => setUsage(data))
      .catch(() => setUsage(null))
  }, [reset])

  useEffect(() => {
    load()
  }, [load])

  const hwLabel = (opt: (typeof HW_OPTIONS)[number]) =>
    'labelKey' in opt ? t(opt.labelKey) : opt.label
  // auto and software always work. A hardware backend is offered only when the server proved it can encode with it
  const hwUnavailable = (value: string) =>
    value !== 'auto' && value !== 'software' && caps?.available?.[value] === false

  return (
    <>
      {loadFailed ? (
        <Alert tone="danger" className="flex items-center justify-between gap-3">
          <span>{t('transcoding.loadFailed')}</span>
          <Button variant="secondary" size="sm" onClick={load}>
            {t('common.retry')}
          </Button>
        </Alert>
      ) : !draft ? (
        <p className="body-secondary">{t('common.loading')}</p>
      ) : (
        <>
          <SettingsSection title={t('serverSettings.transcoding')}>
            {caps && (
              <SettingRow label={t('transcoding.detectedEncoder')}>
                <div className="sm:text-right">
                  <p className="text-sm font-medium">{ENCODER_KEYS[caps.backend] ? t(ENCODER_KEYS[caps.backend]) : caps.summary || t('common.unknown')}</p>
                  {caps.devices && caps.devices.length > 0 && (
                    <ul className="caption">
                      {caps.devices.map((device) => (
                        <li key={device}>{device}</li>
                      ))}
                    </ul>
                  )}
                </div>
              </SettingRow>
            )}
            <SettingRow as="label" label={t('transcoding.segmentDuration')} hint={t('transcoding.segmentDurationHint')}>
              <Input
                type="number"
                min={2}
                max={10}
                step={0.5}
                value={draft.segment_duration}
                onChange={(e) => edit({ segment_duration: parseFloat(e.target.value) || 4 })}
                onBlur={(e) => commit({ segment_duration: clampNumberInput(e.currentTarget, 4) })}
                onKeyDown={blurOnEnter}
                fullWidth={false}
                className="w-32"
              />
            </SettingRow>
            <SettingRow as="label" label={t('transcoding.maxRemoteHeight')} hint={t('transcoding.maxRemoteHeightHint')}>
              <Select
                fullWidth={false}
                className="w-32"
                value={draft.max_remote_height}
                onChange={(e) => commit({ max_remote_height: parseInt(e.target.value, 10) })}
              >
                {HEIGHT_OPTIONS.map((h) => (
                  <option key={h} value={h}>
                    {h}p
                  </option>
                ))}
              </Select>
            </SettingRow>
            <SettingRow as="label" label={t('transcoding.maxRemoteBitrate')} hint={t('transcoding.maxRemoteBitrateHint')}>
              <Input
                type="number"
                min={500}
                max={50000}
                step={500}
                value={draft.max_remote_bitrate_kbps}
                onChange={(e) => edit({ max_remote_bitrate_kbps: parseInt(e.target.value, 10) || 6000 })}
                onBlur={(e) => commit({ max_remote_bitrate_kbps: clampNumberInput(e.currentTarget, 6000) })}
                onKeyDown={blurOnEnter}
                fullWidth={false}
                className="w-32"
              />
            </SettingRow>
            <CheckboxField
              variant="row"
              className="py-4"
              label={t('transcoding.directPlayCap')}
              description={t('transcoding.directPlayCapHint')}
              checked={Boolean(draft.direct_play_bitrate_cap)}
              onChange={(e) => commit({ direct_play_bitrate_cap: e.target.checked })}
            />
            <CheckboxField
              variant="row"
              className="py-4"
              label={t('transcoding.subtitleBurnIn')}
              description={t('transcoding.subtitleBurnInHint')}
              checked={draft.subtitle_burn_in !== false}
              onChange={(e) => commit({ subtitle_burn_in: e.target.checked })}
            />
            <SettingRow as="label" label={t('transcoding.hwAccelOverride')} hint={t('transcoding.hwAccelOverrideHint')}>
              <div className="w-full space-y-1">
                <Select
                  value={draft.hw_accel_override}
                  onChange={(e) =>
                    commit({ hw_accel_override: e.target.value })
                  }
                >
                  {HW_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value} disabled={hwUnavailable(opt.value)}>
                      {hwLabel(opt)}
                    </option>
                  ))}
                </Select>
                {hwUnavailable(draft.hw_accel_override) && (
                  <p className="text-xs text-warning-300/80">
                    {caps?.reasons?.[draft.hw_accel_override] || t('transcoding.hwUnavailable')}
                  </p>
                )}
              </div>
            </SettingRow>
            <SettingRow as="label" label={t('transcoding.softwarePreset')} hint={t('transcoding.softwarePresetHint')}>
              <Select
                value={draft.software_preset || 'auto'}
                onChange={(e) => commit({ software_preset: e.target.value })}
              >
                {PRESET_OPTIONS.map((preset) => (
                  <option key={preset} value={preset}>
                    {preset === 'auto' ? t('transcoding.softwarePresetAuto') : preset}
                  </option>
                ))}
              </Select>
            </SettingRow>
          </SettingsSection>

          <SettingsSection title={t('transcoding.seekPreviews')}>
            <SettingRow as="label" label={t('transcoding.previewInterval')} hint={t('transcoding.previewIntervalHint')}>
              <Select
                fullWidth={false}
                className="w-32"
                value={draft.trickplay_interval}
                onChange={(e) => commit({ trickplay_interval: Number(e.target.value) })}
              >
                {PREVIEW_INTERVALS.map((seconds) => (
                  <option key={seconds} value={seconds}>
                    {t('transcoding.previewSeconds', { seconds: String(seconds) })}
                  </option>
                ))}
              </Select>
            </SettingRow>
          </SettingsSection>

          <SettingsSection title={t('transcoding.cacheBudgets')}>
            {CACHE_BUDGETS.map(({ field, labelKey, hintKey }) => {
              const used = usage?.[USAGE_FIELDS[field]]
              const shrinks = used != null && draft[field] > 0 && draft[field] * 2 ** 30 < used
              const usedNote =
                used == null
                  ? ''
                  : shrinks
                    ? t('transcoding.cacheShrinks', { used: formatBytes(used) })
                    : t('transcoding.cacheUsed', { used: formatBytes(used) })
              return (
                <SettingRow key={field} as="label" label={t(labelKey)} hint={`${t(hintKey)} ${usedNote}`.trim()}>
                  <Input
                    type="number"
                    min={1}
                    max={2000}
                    step={1}
                    value={draft[field]}
                    onChange={(e) => edit({ [field]: parseFloat(e.target.value) || 0 })}
                    onBlur={(e) => commit({ [field]: clampNumberInput(e.currentTarget) })}
                    onKeyDown={blurOnEnter}
                    fullWidth={false}
                    className="w-32"
                  />
                </SettingRow>
              )
            })}
          </SettingsSection>
        </>
      )}
    </>
  )
}
