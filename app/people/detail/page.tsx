// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

'use client'

import DetailRoute from '@/components/pages/DetailRoute'
import PersonDetailPage from '@/components/pages/PersonDetailPage'

export default function Page() {
  return <DetailRoute notFoundKey="personDetail.notFound" render={(id) => <PersonDetailPage personId={id} />} />
}
