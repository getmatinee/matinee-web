// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Catches a throwing page and shows a retry screen in its place

'use client'

import { FiAlertTriangle } from 'react-icons/fi'
import { Button } from '@/components/ui/Button'
import { PageTitle } from '@/components/ui/Typography'
import { useTranslation } from '@/lib/i18n'

export default function PageError({ reset }: { error: Error; reset: () => void }) {
  const { t } = useTranslation()
  return (
    <div className="flex min-h-[60vh] flex-col items-center justify-center gap-4 px-6 text-center">
      <FiAlertTriangle className="h-10 w-10 text-danger-300" />
      <PageTitle>{t('common.error')}</PageTitle>
      <p className="max-w-md body-secondary">{t('common.pageErrorHint')}</p>
      <Button variant="primary" onClick={reset}>
        {t('common.retry')}
      </Button>
    </div>
  )
}
