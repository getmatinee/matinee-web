// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Libraries whose last scan failed, for the hints at the top of the insights overview

import type { LibraryJob } from '@/lib/jobsFeed'
import { isActiveJobStatus } from '@/lib/jobFilters'

// The feed is newest first, so the first ended scan of a library decides and a later good one clears the hint
export function failedScans(jobs: LibraryJob[]): LibraryJob[] {
  const seen = new Set<string>()
  return jobs.filter((job) => {
    if (job.job_type !== 'scan' || isActiveJobStatus(job.status) || job.status === 'cancelled' || seen.has(job.library_id)) return false
    seen.add(job.library_id)
    return job.status === 'failed'
  })
}
