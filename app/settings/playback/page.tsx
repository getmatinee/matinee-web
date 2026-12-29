// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

'use client'

import PlaybackRulesSettings from '@/components/settings/PlaybackRulesSettings'
import TranscodingSettings from '@/components/settings/TranscodingSettings'

export default function PlaybackSettingsPage() {
  return (
    <>
      <PlaybackRulesSettings />
      <TranscodingSettings />
    </>
  )
}
