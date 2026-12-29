// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

import { redirect } from 'next/navigation'

export default function SettingsIndexPage() {
  redirect('/settings/general')
}
