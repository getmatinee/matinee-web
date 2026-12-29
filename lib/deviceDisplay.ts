// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// How a device the server described is rendered, so the admin panel and the account screen name it the same way

import type { IconType } from 'react-icons'
import { FiGlobe, FiMonitor, FiNavigation, FiSmartphone, FiTablet, FiTv } from 'react-icons/fi'

const ICONS: Record<string, IconType> = {
  browser: FiGlobe,
  desktop: FiMonitor,
  phone: FiSmartphone,
  tablet: FiTablet,
  tv: FiTv,
  car: FiNavigation,
}

export function deviceIcon(formFactor?: string): IconType {
  return ICONS[formFactor ?? ''] ?? FiGlobe
}

// Empty label means the server knows nothing, the only case the caller's own wording answers
export function deviceLabel(label: string | undefined, unknown: string): string {
  return label?.trim() || unknown
}
