// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

'use client'

import DetailRoute from '@/components/pages/DetailRoute'
import SeriesDetailPage from '@/components/pages/SeriesDetailPage'

export default function Page() {
  return <DetailRoute notFoundKey="seriesDetail.notFound" render={(id, params) => <SeriesDetailPage mediaId={id} episodeId={params.get('episode') ?? undefined} />} />
}
