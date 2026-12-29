// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// List field of a plugin configuration, one collapsible group of fields per entry
'use client'

import { useState, type ReactNode } from 'react'
import { generateUUID } from '@/lib/api'
import { useTranslation } from '@/lib/i18n'
import type { ListEntry } from '@/lib/pluginList'
import { Button } from '@/components/ui/Button'
import { DisclosureRow } from '@/components/ui/Disclosure'
import { RowGroup } from '@/components/ui/PagedDialog'

export function PluginConfigList({
  label,
  description,
  addLabel,
  entries,
  summarize,
  removing,
  removeBlocked,
  onAdd,
  onRemove,
  children,
}: {
  label: string
  description?: string
  addLabel: string
  entries: ListEntry[]
  summarize: (entry: ListEntry) => { title: string; status: string }
  removing: string | null
  removeBlocked: (entry: ListEntry) => boolean
  onAdd: (entry: ListEntry) => void
  onRemove: (entry: ListEntry) => void
  children: (entry: ListEntry) => ReactNode
}) {
  const { t } = useTranslation()
  const [open, setOpen] = useState<string | null>(null)
  const add = () => {
    const id = generateUUID()
    onAdd({ id })
    setOpen(id)
  }
  return (
    <RowGroup
      list
      title={label}
      hint={description}
      actions={
        <Button variant="secondary" size="sm" className="shrink-0" onClick={add}>
          {addLabel}
        </Button>
      }
    >
      {entries.map((entry) => {
        const { title, status } = summarize(entry)
        const expanded = open === entry.id
        return (
          <div key={entry.id} className="[&>button]:-mx-2 [&>button]:w-[calc(100%+1rem)]">
            <DisclosureRow open={expanded} hoverFill={!expanded} onClick={() => setOpen(expanded ? null : entry.id)}>
              <span className="min-w-0 flex-1 block">
                <span className="block truncate text-sm font-semibold">{title || t('plugins.newEntry')}</span>
                {status && !expanded && <span className="block caption truncate">{status}</span>}
              </span>
            </DisclosureRow>
            {expanded && (
              <div className="-mx-2 mb-3 rounded-control bg-fill px-4 pb-2 pt-1">
                {children(entry)}
                <div className="mt-2 border-t border-line-subtle py-3 text-right">
                  <Button
                    variant="danger"
                    size="sm"
                    loading={removing === entry.id}
                    disabled={removeBlocked(entry)}
                    onClick={() => onRemove(entry)}
                  >
                    {t('common.remove')}
                  </Button>
                </div>
              </div>
            )}
          </div>
        )
      })}
    </RowGroup>
  )
}
