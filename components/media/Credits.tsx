// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Credits block of a detail page, roles in caption text on the left and names in semibold on the right

'use client'

import { Fragment } from 'react'
import Link from 'next/link'
import { DisplayText } from '@/components/ui/Typography'
import { useTranslation } from '@/lib/i18n'
import type { CreditRow, CreditValue } from '@/lib/credits'

function Value({ value }: { value: CreditValue }) {
  const { t } = useTranslation()
  const text = value.textKey ? t(value.textKey) : value.text
  if (!value.href) return <>{text}</>
  if (value.internal) {
    return (
      <Link href={value.href} className="hover:text-primary-300">
        {text}
      </Link>
    )
  }
  return (
    <a
      href={value.href}
      target="_blank"
      rel="noreferrer"
      className="underline decoration-line-strong underline-offset-4 hover:text-primary-300 hover:decoration-current"
    >
      {text}
    </a>
  )
}

export default function Credits({ rows }: { rows: CreditRow[] }) {
  const { t } = useTranslation()
  if (rows.length === 0) return null
  return (
    <section aria-label={t('mediaExtra.moreInfo')}>
      <dl className="grid max-w-3xl grid-cols-[auto_minmax(0,1fr)] items-baseline gap-x-8 gap-y-2">
        {rows.map((row) => (
          <Fragment key={row.labelKey}>
            <dt className="caption">{t(row.labelKey)}</dt>
            <dd>
              <DisplayText size="sm">
                {row.values.map((value, i) => (
                  <Fragment key={value.href ?? value.textKey ?? value.text}>
                    {i > 0 && ', '}
                    <Value value={value} />
                  </Fragment>
                ))}
              </DisplayText>
            </dd>
          </Fragment>
        ))}
      </dl>
    </section>
  )
}
