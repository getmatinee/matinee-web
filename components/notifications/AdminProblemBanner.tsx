// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Banner under the header that keeps server problems in front of the admins until they are fixed

'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { useAuth } from '@/contexts/AuthContext'
import { canManageContent } from '@/lib/contentAccess'
import { formatBytes } from '@/lib/format'
import { useTranslation } from '@/lib/i18n'
import { useOffline } from '@/lib/offline/OfflineProvider'
import { useAlertsFeed, type ServerProblem } from '@/lib/alertsFeed'
import { Alert } from '@/components/ui/Alert'
import { Button } from '@/components/ui/Button'

// Unwritable directories are fixed on the host, so they have no settings page
const PROBLEM_PAGES: Record<string, string> = {
  trickplay_cache: '/settings/playback',
  library_storage: '/settings/libraries',
  library_watch: '/settings/libraries',
  disk_space: '/settings/playback',
  email: '/settings/email',
  database_backup: '/settings/libraries',
}

// Byte counts arrive raw, so every language formats them the same way
function problemParams(problem: ServerProblem): Record<string, string> {
  const params: Record<string, string> = {}
  for (const [key, value] of Object.entries(problem.params ?? {})) {
    params[key] = key.endsWith('_bytes') ? formatBytes(Number(value)) : value
  }
  return params
}

export default function AdminProblemBanner() {
  const { t } = useTranslation()
  const router = useRouter()
  const { user, account } = useAuth()
  const { isOffline } = useOffline()
  const enabled = canManageContent(user, account) && !isOffline
  const { problems, bannerHidden } = useAlertsFeed(enabled)
  const [expanded, setExpanded] = useState(false)

  if (!enabled || bannerHidden || problems.length === 0) return null
  const shown = expanded ? problems : problems.slice(0, 1)
  return (
    <Alert tone={problems.some((problem) => problem.level === 'error') ? 'danger' : 'warning'} className="mx-3 mt-3 sm:mx-4 md:mx-6">
      <ul className="space-y-2">
        {shown.map((problem) => (
          <li key={problem.id} className="flex flex-wrap items-center justify-between gap-2">
            <span className="min-w-0 break-words">{t(problem.code, problemParams(problem))}</span>
            {PROBLEM_PAGES[problem.kind] && (
              <Button size="sm" variant="secondary" onClick={() => router.push(PROBLEM_PAGES[problem.kind])}>
                {t('problems.openSettings')}
              </Button>
            )}
          </li>
        ))}
      </ul>
      {problems.length > 1 && (
        <Button size="sm" variant="secondary" className="mt-2" onClick={() => setExpanded((open) => !open)}>
          {expanded ? t('problems.showFewer') : t('problems.showAll', { count: String(problems.length) })}
        </Button>
      )}
    </Alert>
  )
}
