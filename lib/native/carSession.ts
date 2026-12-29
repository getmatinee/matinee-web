// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Hands the native media layer a server origin and a long-lived device token, so the car browse tree survives app restarts and JWT expiry

import { api, getApiUrl, getAuthToken, getSessionScope, revokeCredentials } from '@/lib/api'
import { isNativeApp } from '@/lib/runtimeConfig'
import { setMediaSessionContext } from '@/lib/native/mediaSession'
import { currentDeviceIdentity, type DeviceIdentity } from '@/lib/deviceIdentity'

const STORAGE_KEY = 'matinee_car_token'
const inFlight = new Map<string, Promise<void>>()
const validated = new Set<string>()

type CarCredential = { scope: string; token: string }

function storedCredential(): CarCredential | null {
  try {
    const stored = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null')
    return typeof stored?.scope === 'string' && stored?.token?.startsWith('mtk_') ? stored : null
  } catch { return null }
}

async function retireCredential(stored: CarCredential): Promise<void> {
  validated.delete(JSON.stringify([stored.scope, stored.token]))
  try {
    const [server] = JSON.parse(stored.scope)
    await revokeCredentials(`${server}/api`, null, stored.token)
  } catch {}
}

// How the minted token shows under My Devices. It backs Android Auto on Android and only the background audio player on iOS
export function nativeTokenDevice(identity: Pick<DeviceIdentity, 'platform' | 'form_factor'>): Pick<DeviceIdentity, 'name' | 'form_factor'> {
  if (identity.platform === 'iOS') return { name: 'Background audio', form_factor: identity.form_factor }
  return { name: 'Android Auto', form_factor: 'car' }
}

export async function ensureCarSessionContext(sessionToken: string | null): Promise<void> {
  if (!isNativeApp()) return
  const scope = getSessionScope()
  const stored = storedCredential()
  if (stored && (stored.scope !== scope || sessionToken?.startsWith('mtk_'))) {
    localStorage.removeItem(STORAGE_KEY)
    if (stored.token !== sessionToken) void retireCredential(stored)
  }
  if (!sessionToken || !scope) {
    localStorage.removeItem(STORAGE_KEY)
    await setMediaSessionContext('', '', '', null)
    return
  }
  const [baseUrl, userId] = JSON.parse(scope) as [string, string]
  if (sessionToken.startsWith('mtk_')) {
    await setMediaSessionContext(baseUrl, userId, sessionToken, scope)
    return
  }
  const flightKey = JSON.stringify([scope, sessionToken])
  const existing = inFlight.get(flightKey)
  if (existing) return existing
  const baseURL = getApiUrl()
  const current = () => scope === getSessionScope() && sessionToken === getAuthToken()
  const pending = (async () => {
    const stored = storedCredential()
    if (stored?.scope === scope && stored.token?.startsWith('mtk_')) {
      const key = JSON.stringify([scope, stored.token])
      let valid = validated.has(key)
      if (!valid) {
        try {
          const response = await fetch(`${baseURL}/me/devices`, { headers: { Authorization: `Bearer ${stored.token}` } })
          valid = response.status !== 401 && response.status !== 403
        } catch { valid = true }
      }
      if (!current()) return
      if (valid) {
        validated.add(key)
        await setMediaSessionContext(baseUrl, userId, stored.token, scope)
        return
      }
    }
    if (!current()) return
    localStorage.removeItem(STORAGE_KEY)
    await setMediaSessionContext(baseUrl, userId, sessionToken, scope)
    if (!current()) return
    const identity = await currentDeviceIdentity()
    const { data } = await api.post(
      '/me/devices',
      { ...identity, ...nativeTokenDevice(identity) },
      { expectedSession: { scope, token: sessionToken, baseURL } },
    )
    if (!data?.token?.startsWith('mtk_')) return
    if (!current()) {
      await retireCredential({ scope, token: data.token })
      return
    }
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ scope, token: data.token }))
    validated.add(JSON.stringify([scope, data.token]))
    await setMediaSessionContext(baseUrl, userId, data.token, scope)
  })().finally(() => { if (inFlight.get(flightKey) === pending) inFlight.delete(flightKey) })
  inFlight.set(flightKey, pending)
  return pending
}
