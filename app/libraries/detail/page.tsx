// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

'use client'

import DetailRoute from '@/components/pages/DetailRoute'
import LibraryDetailPage from '@/components/pages/LibraryDetailPage'

export default function Page() {
  return (
    <DetailRoute
      notFoundKey="libraryPage.notFound"
      render={(id, params) => (
        <LibraryDetailPage libraryId={id} initialSort={params.get('sort') ?? undefined} initialGenre={params.get('genre') ?? undefined} />
      )}
    />
  )
}
