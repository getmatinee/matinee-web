// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Library activity tab of the insights page, the job feed behind a status and a library filter
'use client'

import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from '@/lib/i18n'
import { useJobsFeed } from '@/lib/jobsFeed'
import { JOB_STATUS_FILTERS, JobStatusFilter, filterJobs, jobLibraries } from '@/lib/jobFilters'
import { Select } from '@/components/ui/Input'
import LibraryActivityList from '@/components/settings/LibraryActivityList'
import { PageFilters } from '@/components/settings/PageFilters'

const STATUS_FILTER_KEYS: Record<JobStatusFilter, string> = {
  all: 'libraryActivity.anyStatus',
  running: 'libraryActivity.filterRunning',
  failed: 'libraryActivity.filterFailed',
}

export default function LibraryActivityPanel({ filters, openJobId }: { filters: HTMLElement | null; openJobId?: string }) {
  const { t } = useTranslation()
  const { jobs } = useJobsFeed(true)
  const [status, setStatus] = useState<JobStatusFilter>('all')
  const [libraryId, setLibraryId] = useState('all')
  const libraries = useMemo(() => jobLibraries(jobs), [jobs])
  const visible = useMemo(() => filterJobs(jobs, status, libraryId), [jobs, status, libraryId])

  // The chosen library can age out of the capped feed, so this falls back to all
  useEffect(() => {
    if (libraryId !== 'all' && !libraries.some((lib) => lib.id === libraryId)) setLibraryId('all')
  }, [libraries, libraryId])

  return (
    <>
      <PageFilters slot={filters}>
        <Select fullWidth={false} aria-label={t('mediaExtra.status')} value={status} onChange={(e) => setStatus(e.target.value as JobStatusFilter)}>
          {JOB_STATUS_FILTERS.map((id) => (
            <option key={id} value={id}>{t(STATUS_FILTER_KEYS[id])}</option>
          ))}
        </Select>
        {libraries.length > 1 && (
          <Select fullWidth={false} aria-label={t('activity.colLibrary')} value={libraryId} onChange={(e) => setLibraryId(e.target.value)}>
            <option value="all">{t('libraryActivity.allLibraries')}</option>
            {libraries.map((lib) => (
              <option key={lib.id} value={lib.id}>{lib.name}</option>
            ))}
          </Select>
        )}
      </PageFilters>
      <LibraryActivityList
        jobs={visible}
        openJobId={openJobId}
        emptyText={t(jobs.length === 0 ? 'libraryActivity.noRecentJobs' : 'libraryActivity.noMatchingJobs')}
      />
    </>
  )
}
