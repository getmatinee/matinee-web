// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Two-column user matcher for plugin usermatch fields, pairing Matinee users with source users for migration
'use client'

import { useState } from 'react'
import type { DragEvent } from 'react'
import { FiX } from 'react-icons/fi'
import { IconButton } from '@/components/ui/Button'
import { Select } from '@/components/ui/Input'
import { SubHeading } from '@/components/ui/Typography'
import { useTranslation } from '@/lib/i18n'
import { cn } from '@/lib/cn'

export interface MatchOption {
  value: string
  label: string
  disabled?: boolean
  note?: string
}

export interface MatchData {
  remote: MatchOption[]
  local: MatchOption[]
  suggested: Record<string, string>
}

export function PluginUserMatch({
  data,
  value,
  onChange,
}: {
  data: MatchData
  value: Record<string, string> | undefined
  onChange: (next: Record<string, string>) => void
}) {
  const { t } = useTranslation()
  const [dragLocal, setDragLocal] = useState<string | null>(null)
  const [overZone, setOverZone] = useState<string | null>(null)

  const effective: Record<string, string> = value && typeof value === 'object' && Object.keys(value).length ? value : data.suggested || {}

  const assign = (remote: string, local: string) => {
    const next: Record<string, string> = {}
    for (const key of Object.keys(effective)) {
      if (effective[key] !== local) next[key] = effective[key]
    }
    next[remote] = local
    onChange(next)
  }

  const unassign = (remote: string) => {
    const next = { ...effective }
    delete next[remote]
    onChange(next)
  }

  const clearDrag = () => {
    setDragLocal(null)
    setOverZone(null)
  }

  const dropOn = (e: DragEvent, remote: string | null) => {
    e.preventDefault()
    if (!dragLocal) return
    if (remote === null) {
      for (const key of Object.keys(effective)) {
        if (effective[key] === dragLocal) unassign(key)
      }
    } else {
      assign(remote, dragLocal)
    }
    clearDrag()
  }

  const localByValue = new Map(data.local.map((l) => [l.value, l]))
  const assignedLocals = new Set(Object.values(effective))
  const pool = data.local.filter((l) => !assignedLocals.has(l.value))
  const remoteValues = new Set(data.remote.map((r) => r.value))
  const orphanRemotes = Object.keys(effective).filter((k) => !remoteValues.has(k))

  const chip = (localValue: string, remote: string | null) => {
    const local = localByValue.get(localValue)
    return (
      <span
        key={localValue}
        draggable
        onDragStart={() => setDragLocal(localValue)}
        onDragEnd={clearDrag}
        className={cn(
          'inline-flex items-center gap-1 rounded-control bg-fill-2 px-2.5 py-1 text-sm cursor-grab active:cursor-grabbing select-none',
          dragLocal === localValue && 'opacity-50',
          !local && 'bg-fill-2 text-ink-60',
        )}
      >
        <span className="truncate max-w-[10rem]">{local ? local.label : t('plugins.matchUnknownUser') + ' (' + localValue + ')'}</span>
        {remote !== null && (
          <IconButton
            size="sm"
            shape="circle"
            onClick={() => unassign(remote)}
            aria-label={t('plugins.matchRemove')}
            className="-my-1 -mr-1"
          >
            <FiX className="w-3 h-3" />
          </IconButton>
        )}
      </span>
    )
  }

  const row = (remote: MatchOption, orphan: boolean) => {
    const assigned = effective[remote.value]
    const droppable = !remote.disabled && !orphan
    return (
      <li
        key={remote.value}
        onDragOver={(e) => {
          if (!droppable || !dragLocal) return
          e.preventDefault()
          setOverZone(remote.value)
        }}
        onDragLeave={() => setOverZone((z) => (z === remote.value ? null : z))}
        onDrop={(e) => droppable && dropOn(e, remote.value)}
        className={cn(
          '-mx-2 flex items-center gap-3 rounded-control px-2 py-2',
          overZone === remote.value && 'bg-primary-tint-10',
          (remote.disabled || orphan) && 'opacity-60',
        )}
      >
        <div className="min-w-0 flex-1">
          <p className={orphan ? 'body-secondary truncate' : 'text-sm truncate'}>{remote.label}</p>
          {remote.note && <p className="caption truncate">{remote.note}</p>}
        </div>
        <div className="shrink-0">
          {assigned ? (
            chip(assigned, remote.value)
          ) : remote.disabled || orphan ? (
            <span className="caption">-</span>
          ) : (
            <Select
              fullWidth={false}
              value=""
              onChange={(e) => e.target.value && assign(remote.value, e.target.value)}
              className="text-sm"
              aria-label={t('plugins.matchAssign')}
            >
              <option value="">{t('plugins.matchAssign')}</option>
              {pool.map((l) => (
                <option key={l.value} value={l.value}>
                  {l.label}
                </option>
              ))}
            </Select>
          )}
        </div>
      </li>
    )
  }

  return (
    <div className="space-y-3">
      <ul className="divide-y divide-line-subtle">
        {data.remote.map((remote) => row(remote, false))}
        {orphanRemotes.map((value) => row({ value, label: t('plugins.matchUnknownUser') + ' (' + value + ')' }, true))}
      </ul>
      <div
        onDragOver={(e) => {
          if (!dragLocal) return
          e.preventDefault()
          setOverZone('')
        }}
        onDragLeave={() => setOverZone((z) => (z === '' ? null : z))}
        onDrop={(e) => dropOn(e, null)}
        className={cn('-mx-2 rounded-control px-2 py-2', overZone === '' && 'bg-primary-tint-10')}
      >
        <SubHeading as="h4" className="mb-1.5">
          {t('plugins.matchPool')}
        </SubHeading>
        {pool.length === 0 ? (
          <p className="caption">{t('plugins.matchPoolEmpty')}</p>
        ) : (
          <div className="flex flex-wrap gap-1.5">{pool.map((l) => chip(l.value, null))}</div>
        )}
      </div>
    </div>
  )
}
