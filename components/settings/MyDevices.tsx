// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Device tokens of the mobile apps and other native clients, with create and revoke
'use client'

import { useCallback, useEffect, useState } from 'react'
import { api } from '@/lib/api'
import { useConfirm } from '@/contexts/ConfirmContext'
import { useDateTimeFormat, useTranslation } from '@/lib/i18n'
import { useToast } from '@/lib/useToast'
import { Button } from '@/components/ui/Button'
import { RowGroup } from '@/components/ui/PagedDialog'
import { RetryAlert } from '@/components/ui/Alert'
import { Input } from '@/components/ui/Input'
import { copyText, selectAllOnFocus } from '@/lib/clipboard'
import DeviceIdentityLine from '@/components/media/DeviceIdentityLine'

const DEVICE_PAGE = 5

interface Device {
  id: string
  name: string
  label?: string
  detail?: string
  form_factor?: string
  created_at: string
  last_used_at: string | null
  ip?: string | null
}

export default function MyDevices() {
  const { t } = useTranslation()
  const confirm = useConfirm()
  const { formatDateTime } = useDateTimeFormat()
  const toast = useToast()
  const [devices, setDevices] = useState<Device[]>([])
  const [name, setName] = useState('')
  const [creating, setCreating] = useState(false)
  const [freshToken, setFreshToken] = useState<{ id: string; token: string } | null>(null)
  const [visibleCount, setVisibleCount] = useState(DEVICE_PAGE)

  const [failed, setFailed] = useState(false)
  const [adding, setAdding] = useState(false)

  const load = useCallback(async () => {
    try {
      const { data } = await api.get('/me/devices')
      setDevices(data.devices || [])
      setFailed(false)
    } catch {
      setFailed(true)
    }
  }, [])

  useEffect(() => {
    load()
  }, [load])

  const createDevice = async () => {
    if (!name.trim()) return
    setCreating(true)
    try {
      const { data } = await api.post('/me/devices', { name: name.trim() })
      setName('')
      setAdding(false)
      setFreshToken({ id: data.id, token: data.token })
      await load()
    } catch {
      toast.error('common.saveFailed')
    } finally {
      setCreating(false)
    }
  }

  const revokeDevice = async (device: Device) => {
    if (
      !(await confirm({
        title: t('userSettings.deviceRevokeConfirm', { name: device.name }),
        confirmLabel: t('common.signOut'),
        tone: 'danger',
      }))
    )
      return
    try {
      await api.delete(`/me/devices/${device.id}`)
      if (freshToken?.id === device.id) setFreshToken(null)
      await load()
    } catch {
      toast.error('common.saveFailed')
    }
  }

  const copyToken = async () => {
    if (!freshToken) return
    if (await copyText(freshToken.token)) toast.success('common.copied')
    else toast.error('common.copyFailed')
  }

  return (
    <RowGroup
      list
      title={t('userSettings.devicesTitle')}
      actions={
        <Button variant="secondary" size="sm" aria-expanded={adding} onClick={() => setAdding(!adding)}>
          {adding ? t('common.cancel') : t('userSettings.addDevice')}
        </Button>
      }
    >
      {adding && (
        <div className="flex gap-2 py-3">
          <Input
            value={name}
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && createDevice()}
            placeholder={t('userSettings.deviceNamePlaceholder')}
            className="flex-1"
          />
          <Button variant="primary" onClick={createDevice} disabled={creating || !name.trim()}>
            {t('common.create')}
          </Button>
        </div>
      )}
      {freshToken && (
        <div className="space-y-2 py-3">
          <p className="text-sm font-medium">{t('userSettings.deviceTokenNote')}</p>
          <div className="flex items-stretch gap-2">
            <Input
              readOnly
              value={freshToken.token}
              onFocus={selectAllOnFocus}
              onClick={selectAllOnFocus}
              className="min-w-0 flex-1"
              aria-label={t('userSettings.deviceTokenNote')}
            />
            <Button variant="primary" onClick={copyToken} className="shrink-0">
              {t('userSettings.copy')}
            </Button>
          </div>
        </div>
      )}
      {failed ? (
        <RetryAlert retryLabel={t('common.retry')} onRetry={() => void load()}>
          {t('userSettings.devicesLoadFailed')}
        </RetryAlert>
      ) : devices.length === 0 ? (
        <p className="caption py-3">{t('userSettings.noDevices')}</p>
      ) : (
        devices.slice(0, visibleCount).map((device) => (
          <div key={device.id} className="flex items-center gap-3 py-2.5">
            <div className="min-w-0 flex-1">
              <DeviceIdentityLine
                label={device.label || device.name}
                detail={device.detail}
                formFactor={device.form_factor}
                className="text-sm font-medium"
              />
              <p className="caption">
                {device.last_used_at
                  ? t('userSettings.deviceLastUsed', { date: formatDateTime(device.last_used_at) })
                  : t('userSettings.deviceNeverUsed')}
                {device.ip && `, ${device.ip}`}
              </p>
            </div>
            <Button variant="ghost" size="sm" onClick={() => revokeDevice(device)} className="shrink-0">
              {t('common.signOut')}
            </Button>
          </div>
        ))
      )}
      {devices.length > visibleCount && (
        <Button variant="ghost" size="sm" className="mt-1" onClick={() => setVisibleCount((count) => count + DEVICE_PAGE)}>
          {t('common.showMore')}
        </Button>
      )}
    </RowGroup>
  )
}
