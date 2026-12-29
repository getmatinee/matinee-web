// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// The library job feed as a dialog, opened from the top bar
'use client'

import { useTranslation } from '@/lib/i18n'
import { useJobsFeed } from '@/lib/jobsFeed'
import { Dialog } from '@/components/ui/Dialog'
import LibraryActivityList from '@/components/settings/LibraryActivityList'

export default function LibraryActivityModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t } = useTranslation()
  const { jobs } = useJobsFeed(open)

  return (
    <Dialog
      open={open}
      onClose={onClose}
      size="full"
      title={t('serverSettings.libraryActivity')}
    >
      <LibraryActivityList jobs={jobs} emptyText={t('libraryActivity.noRecentJobs')} />
    </Dialog>
  )
}
