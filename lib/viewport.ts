// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Phone layout test for script, the exact complement of the Tailwind sm breakpoint the stylesheets switch on

const PHONE_QUERY = 'not all and (min-width: 40rem)'

export function phoneViewportQuery(): MediaQueryList {
  return window.matchMedia(PHONE_QUERY)
}

export function isPhoneViewport(): boolean {
  return typeof window !== 'undefined' && phoneViewportQuery().matches
}
