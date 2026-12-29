// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// First-launch screen of the native app, where the user enters the server URL and it is checked against /api/health

'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Field, PageTitle } from '@/components/ui/Typography'
import { Input } from '@/components/ui/Input'
import { Button } from '@/components/ui/Button'
import { Alert } from '@/components/ui/Alert'
import { useAuth } from '@/contexts/AuthContext'
import { useTranslation } from '@/lib/i18n'
import { getServerBaseUrl, isNativeApp, setServerBaseUrl } from '@/lib/runtimeConfig'
import { isServerOutdated } from '@/lib/serverLevel'
import { AuthCard, AuthFrame } from '@/components/layout/AuthFrame'

const PROBE_TIMEOUT_MS = 6000

async function fetchWithTimeout(url: string): Promise<Response> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), PROBE_TIMEOUT_MS)
  try {
    return await fetch(url, { signal: controller.signal })
  } finally {
    clearTimeout(timer)
  }
}

// Only an older server is incompatible, since this app ignores the fields a newer one adds
async function probeServer(base: string): Promise<'ok' | 'incompatible' | 'unreachable'> {
  try {
    if (!(await fetchWithTimeout(`${base}/api/health`)).ok) return 'unreachable'
  } catch {
    return 'unreachable'
  }
  try {
    const res = await fetchWithTimeout(`${base}/api/version`)
    if (!res.ok) return 'ok'
    const level = (await res.json())?.api_version
    return isServerOutdated(typeof level === 'number' ? level : null) ? 'incompatible' : 'ok'
  } catch {
    return 'ok'
  }
}

export default function ConnectPage() {
  const { t } = useTranslation()
  const router = useRouter()
  const { refreshStatus } = useAuth()
  const [serverUrl, setServerUrl] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const finishConnect = async (base: string) => {
    setServerBaseUrl(base)
    await refreshStatus()
    router.push('/login')
  }

  useEffect(() => {
    if (!isNativeApp()) {
      router.replace('/')
      return
    }
    const existing = getServerBaseUrl()
    if (existing) setServerUrl(existing)
  }, [router])

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (loading) return
    setError('')

    let candidate = serverUrl.trim().replace(/\/+$/, '').replace(/\/api$/, '')
    if (!candidate) return
    if (!/^https?:\/\//i.test(candidate)) {
      candidate = `https://${candidate}`
    }

    // Servers without TLS answer only over http, so an https address that stays silent is tried once more without it
    const bases = candidate.startsWith('https://') ? [candidate, candidate.replace(/^https:\/\//, 'http://')] : [candidate]
    setLoading(true)
    try {
      for (const base of bases) {
        const result = await probeServer(base)
        if (result === 'unreachable') continue
        if (result === 'incompatible') setError(t('connect.incompatible'))
        else await finishConnect(base)
        return
      }
      setError(t('connect.error'))
    } catch {
      setError(t('connect.error'))
    } finally {
      setLoading(false)
    }
  }

  return (
    <AuthFrame>
      <AuthCard>
        <PageTitle className="mb-2 text-center">{t('connect.title')}</PageTitle>
        <p className="body-secondary text-center mb-8">{t('connect.subtitle')}</p>

        {error && (
          <Alert tone="danger" className="mb-4">
            {error}
          </Alert>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <Field label={t('connect.serverUrl')}>
            <Input
              type="text"
              value={serverUrl}
              onChange={(e) => setServerUrl(e.target.value)}
              required
              autoFocus
              inputMode="url"
              autoCapitalize="none"
              autoCorrect="off"
              placeholder="https://matinee.example.com"
            />
          </Field>

          <Button type="submit" variant="primary" fullWidth disabled={loading || !serverUrl.trim()}>
            {loading ? t('connect.checking') : t('connect.connect')}
          </Button>
        </form>
      </AuthCard>
    </AuthFrame>
  )
}
