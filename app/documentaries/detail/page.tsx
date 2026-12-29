// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

'use client'

import DetailRoute from '@/components/pages/DetailRoute'
import VideoDetailPage from '@/components/pages/VideoDetailPage'

export default function Page() {
  return <DetailRoute notFoundKey="documentaryDetail.notFound" render={(id) => <VideoDetailPage mediaId={id} notFoundKey="documentaryDetail.notFound" />} />
}
