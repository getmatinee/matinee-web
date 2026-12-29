// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// The device behind a stream or an entry of the device list, named the same way wherever it is shown

'use client'

import { createElement } from 'react'
import { deviceIcon, deviceLabel } from '@/lib/deviceDisplay'
import { useTranslation } from '@/lib/i18n'

export default function DeviceIdentityLine({
  label,
  detail,
  formFactor,
  className,
}: {
  label?: string
  detail?: string
  formFactor?: string
  className?: string
}) {
  const { t } = useTranslation()
  return (
    <span className={`flex items-center gap-1.5 min-w-0 ${className ?? ''}`}>
      {createElement(deviceIcon(formFactor), { className: 'w-3.5 h-3.5 shrink-0 opacity-70' })}
      <span className="truncate">
        {deviceLabel(label, t('common.unknownDevice'))}
        {detail ? <span className="text-ink-40">{`, ${detail}`}</span> : null}
      </span>
    </span>
  )
}
