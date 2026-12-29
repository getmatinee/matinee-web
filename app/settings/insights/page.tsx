// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Switches between the overview, user activity, library activity and server log panels, with the filters of a panel in the same row

'use client'

import { useState } from 'react'
import { useTranslation } from '@/lib/i18n'
import { Tabs } from '@/components/ui/Tabs'
import ActivityOverview from '@/components/settings/ActivityOverview'
import UserActivity from '@/components/settings/UserActivity'
import LibraryActivityPanel from '@/components/settings/LibraryActivityPanel'
import ServerLogsPanel from '@/components/settings/ServerLogsPanel'

type ActivitySection = 'overview' | 'usage' | 'jobs' | 'logs'

export default function ActivitySettingsPage() {
  const { t } = useTranslation()
  const [section, setSection] = useState<ActivitySection>('overview')
  const [openJobId, setOpenJobId] = useState<string>()
  const [filters, setFilters] = useState<HTMLDivElement | null>(null)

  const sections = [
    { id: 'overview', label: t('common.overview') },
    { id: 'usage', label: t('activity.userActivity') },
    { id: 'jobs', label: t('serverSettings.libraryActivity') },
    { id: 'logs', label: t('serverSettings.serverLogs') },
  ]

  const show = (next: ActivitySection, jobId?: string) => {
    setOpenJobId(jobId)
    setSection(next)
  }

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3 sm:min-h-10">
        <Tabs items={sections} active={section} onChange={(id) => show(id as ActivitySection)} variant="soft" className="max-w-full" />
        <div ref={setFilters} className="flex flex-wrap items-center gap-2 text-sm empty:hidden" />
      </div>

      <div className="space-y-6">
        {section === 'overview' && <ActivityOverview onOpenJob={(id) => show('jobs', id)} />}
        {section === 'usage' && <UserActivity filters={filters} />}
        {section === 'jobs' && <LibraryActivityPanel filters={filters} openJobId={openJobId} />}
        {section === 'logs' && <ServerLogsPanel filters={filters} />}
      </div>
    </>
  )
}
