// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Permissions a plugin asks for as one line of text, each with its explanation as a tooltip

'use client'

import { Fragment } from 'react'
import { useTranslation } from '@/lib/i18n'

const KNOWN_SCOPES = ['network', 'playlists', 'storage', 'watch-states', 'metadata-providers', 'scanners', 'auth', 'ldap', 'libraries'] as const

function scopeKey(scope: string): string {
  return scope.replace(/-([a-z])/g, (_, c: string) => c.toUpperCase())
}

export function useScopeLabels() {
  const { t } = useTranslation()
  const label = (scope: string) =>
    (KNOWN_SCOPES as readonly string[]).includes(scope) ? t(`plugins.scope.${scopeKey(scope)}`) : scope
  const describe = (scope: string) =>
    (KNOWN_SCOPES as readonly string[]).includes(scope) ? t(`plugins.scopeHint.${scopeKey(scope)}`) : ''
  return { label, describe }
}

export default function PluginScopes({ scopes }: { scopes?: string[] }) {
  const { label, describe } = useScopeLabels()
  if (!scopes || scopes.length === 0) return null
  return (
    <p className="caption mt-1">
      {scopes.map((scope, i) => (
        <Fragment key={scope}>
          {i > 0 && ', '}
          <span title={describe(scope) || undefined} className="underline decoration-dotted decoration-line-strong underline-offset-2">
            {label(scope)}
          </span>
        </Fragment>
      ))}
    </p>
  )
}
