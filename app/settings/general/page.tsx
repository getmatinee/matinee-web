// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

'use client'

import ServerLanguageSettings from '@/components/settings/ServerLanguageSettings'
import SettingsAbout from '@/components/settings/SettingsAbout'

export default function GeneralSettingsPage() {
  return (
    <>
      <ServerLanguageSettings />
      <SettingsAbout />
    </>
  )
}
