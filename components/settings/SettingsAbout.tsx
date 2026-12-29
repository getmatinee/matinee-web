// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// About section for the settings page with app and API version plus website and source repository links
'use client'

import { useEffect, useState } from 'react'
import { FiExternalLink, FiGithub } from 'react-icons/fi'
import { api } from '@/lib/api'
import { product } from '@/lib/product'
import { useTranslation } from '@/lib/i18n'

interface VersionInfo {
  product?: string
  app_version?: string
  api_version?: number
  website_url?: string
  repository_url?: string
}

export default function SettingsAbout() {
  const { t } = useTranslation()
  const [info, setInfo] = useState<VersionInfo | null>(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    api
      .get('/version')
      .then(({ data }) => {
        setInfo(data)
        setFailed(false)
      })
      .catch(() => setFailed(true))
  }, [])

  const productName = info?.product || product.name
  const appVersion = info?.app_version
  const apiVersion = info?.api_version
  const websiteUrl = info?.website_url || product.websiteUrl
  const repositoryUrl = info?.repository_url || product.repositoryUrl

  return (
    <div className="pt-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          {appVersion && (
            <p className="text-sm font-medium text-ink-80">
              {t('settingsAbout.version', { product: productName, version: appVersion })}
            </p>
          )}
          {apiVersion != null && (
            <p className="hint">
              {t('settingsAbout.apiVersion', { version: String(apiVersion) })}
            </p>
          )}
          {failed && (
            <p className="text-xs text-warning-300/80 mt-1">{t('settingsAbout.loadFailed')}</p>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-4 text-sm">
          <a
            href={websiteUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 text-primary-300 hover:text-primary-200 transition"
          >
            <FiExternalLink className="w-4 h-4" />
            {t('common.website')}
          </a>
          <a
            href={repositoryUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 text-primary-300 hover:text-primary-200 transition"
          >
            <FiGithub className="w-4 h-4" />
            {t('settingsAbout.source')}
          </a>
        </div>
      </div>
    </div>
  )
}
