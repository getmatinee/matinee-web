// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

'use client'

import DetailRoute from '@/components/pages/DetailRoute'
import BookSeriesPage from '@/components/pages/BookSeriesPage'

export default function Page() {
  return (
    <DetailRoute
      param="name"
      notFoundKey="bookSeries.notFound"
      render={(name, params) => <BookSeriesPage name={name} libraryId={params.get('library_id') || undefined} />}
    />
  )
}
