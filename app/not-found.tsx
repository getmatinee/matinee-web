// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Shown for an address the web app does not know

'use client'

import { EmptyState } from '@/components/ui/EmptyState'
import { useTranslation } from '@/lib/i18n'

export default function NotFound() {
  const { t } = useTranslation()
  return <EmptyState>{t('common.pageNotFound')}</EmptyState>
}
