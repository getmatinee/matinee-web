// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// One plugin in the installed or catalog list, with its icon, name, version, description, scopes and controls
'use client'

import type { ReactNode } from 'react'
import { FiExternalLink } from 'react-icons/fi'
import { cn } from '@/lib/cn'
import { useTranslation } from '@/lib/i18n'
import PluginScopes from '@/components/settings/PluginScopes'


export function pluginByline(
  version: string,
  author: string | undefined,
  t: (key: string, vars?: Record<string, string>) => string,
): string {
  return author ? `v${version}, ${t('plugins.by', { author })}` : `v${version}`
}

export function PluginRow({
  icon,
  name,
  version,
  author,
  description,
  error,
  scopes,
  homepage,
  muted = false,
  badges,
  children,
}: {
  icon?: string
  name: string
  version: string
  author?: string
  description?: string
  error?: string
  scopes?: string[]
  homepage?: string
  muted?: boolean
  badges?: ReactNode
  children?: ReactNode
}) {
  const { t } = useTranslation()
  const title = <span className={cn('truncate font-semibold', muted && 'opacity-50')}>{name}</span>
  return (
    <li className="tile flex flex-col gap-3 sm:flex-row sm:items-start sm:gap-6">
      {icon && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={icon} alt="" width={40} height={40} className="h-10 w-10 shrink-0 rounded-control object-cover" />
      )}
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          {homepage ? (
            <a
              href={homepage}
              target="_blank"
              rel="noopener noreferrer"
              title={t('plugins.openDocs')}
              className="inline-flex min-w-0 items-center gap-1 hover:text-primary-200"
            >
              {title}
              <FiExternalLink className="h-3.5 w-3.5 shrink-0 text-ink-50" />
            </a>
          ) : (
            title
          )}
          {badges}
        </div>
        <p className="caption">{pluginByline(version, author, t)}</p>
        {description && <p className="caption line-clamp-2">{description}</p>}
        {error && <p className="text-xs text-danger-300 break-words">{error}</p>}
        <PluginScopes scopes={scopes} />
      </div>
      {children && <div className="flex flex-wrap items-center gap-1 sm:justify-end">{children}</div>}
    </li>
  )
}
