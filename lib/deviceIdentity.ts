// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// What this device says about itself beyond its user agent. Browsers report only their shape and the server reads the rest from the agent

'use client'

import { App } from '@capacitor/app'
import { Device } from '@capacitor/device'
import { api } from '@/lib/api'
import { isNativeApp } from '@/lib/runtimeConfig'

type DeviceFormFactor = 'browser' | 'desktop' | 'phone' | 'tablet' | 'tv' | 'car'

export interface DeviceIdentity {
  name: string
  form_factor: DeviceFormFactor
  platform: string
  model: string
  os_version: string
  app_version: string
}

const PLATFORM_NAMES: Record<string, string> = { ios: 'iOS', android: 'Android', web: '' }

// iOS 16 and later answer a generic name without the device-name entitlement, so the model stands in for these
const GENERIC_NAMES = new Set(['iphone', 'ipad', 'ipod touch', 'android', 'localhost'])

export async function currentDeviceIdentity(): Promise<DeviceIdentity> {
  const identity: DeviceIdentity = {
    name: '',
    form_factor: 'browser',
    platform: '',
    model: '',
    os_version: '',
    app_version: '',
  }
  if (!isNativeApp()) return identity
  try {
    const info = await Device.getInfo()
    const name = (info.name ?? '').trim()
    identity.name = GENERIC_NAMES.has(name.toLowerCase()) ? '' : name
    identity.platform = PLATFORM_NAMES[info.operatingSystem] ?? info.operatingSystem ?? ''
    identity.model = [info.manufacturer, info.model].filter(Boolean).join(' ').trim()
    identity.os_version = (info.osVersion ?? '').trim()
    identity.form_factor = info.model?.toLowerCase().includes('ipad') ? 'tablet' : 'phone'
  } catch {
    identity.form_factor = 'phone'
  }
  try {
    identity.app_version = (await App.getInfo()).version
  } catch {}
  return identity
}

// Sent once per app start, and the server keeps whatever a field leaves empty
export async function registerDeviceIdentity(identity?: DeviceIdentity): Promise<void> {
  try {
    await api.put('/me/device', identity ?? (await currentDeviceIdentity()))
  } catch {}
}
