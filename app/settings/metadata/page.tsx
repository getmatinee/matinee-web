// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

'use client'

import CastSettings from '@/components/settings/CastSettings'
import MetadataSettings from '@/components/settings/MetadataSettings'

export default function MetadataSettingsPage() {
  return (
    <>
      <MetadataSettings />
      <CastSettings />
    </>
  )
}
