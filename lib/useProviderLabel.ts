// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Display names of metadata providers, kept out of the provider table so it stays free of React

'use client'

import { useTranslation } from '@/lib/i18n'
import { METADATA_PROVIDERS } from '@/lib/metadataProviders'

// Only the local provider is translated since the rest are brands, and unknown ids still render because plugins register them at runtime
export function useProviderLabel(): (id: string) => string {
  const { t } = useTranslation()
  return (id: string) => {
    if (id === 'local') return t('metadataSettings.localProvider')
    if (id === 'fanarttv') return 'fanart.tv'
    return METADATA_PROVIDERS.find((provider) => provider.id === id)?.label ?? id
  }
}
