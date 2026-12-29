// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Live server log viewer streaming entries over WebSocket, filterable by source, level and text search
'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { FiArrowDown } from 'react-icons/fi'
import { dayLabel, groupByDay } from '@/lib/dayGroups'
import { createReconnectingSocket } from '@/lib/ws'
import { useDateTimeFormat, useTranslation } from '@/lib/i18n'
import { useStickToBottom } from '@/lib/useStickToBottom'
import { Button } from '@/components/ui/Button'
import { Select } from '@/components/ui/Input'
import { PageFilters } from '@/components/settings/PageFilters'

interface LogEntry {
  timestamp: string
  level: string
  source: string
  message: string
}

function logEntryKey(entry: LogEntry): string {
  return `${entry.timestamp}|${entry.source}|${entry.message}`
}

const LEVELS = ['error', 'warn', 'info', 'debug'] as const
type Level = (typeof LEVELS)[number]

const LEVEL_KEYS: Record<Level, string> = {
  debug: 'serverLogs.levelDebug',
  info: 'serverLogs.levelInfo',
  warn: 'serverLogs.levelWarn',
  error: 'serverLogs.levelError',
}

// Info is the normal case, so its lines carry no word
const NAMED_LEVELS: Partial<Record<Level, string>> = {
  debug: 'text-ink-40',
  warn: 'text-warning-300',
  error: 'text-danger-300',
}

const SOURCE_KEYS: Record<string, string> = {
  backend: 'serverLogs.filterBackend',
  frontend: 'serverLogs.filterFrontend',
  plugin: 'common.plugins',
  downloads: 'common.downloads',
}

function levelOf(entry: LogEntry): Level {
  return entry.level === 'debug' || entry.level === 'warn' || entry.level === 'error' ? entry.level : 'info'
}

export default function ServerLogsPanel({ filters }: { filters: HTMLElement | null }) {
  const { t, languageTag } = useTranslation()
  const format = useDateTimeFormat()
  const [entries, setEntries] = useState<LogEntry[]>([])
  const [source, setSource] = useState('all')
  const [level, setLevel] = useState<Level | 'all'>('all')
  const [search, setSearch] = useState('')
  const log = useStickToBottom<HTMLDivElement>(entries)

  const appendEntries = useCallback((incoming: LogEntry[]) => {
    setEntries((prev) => {
      const seen = new Set(prev.map(logEntryKey))
      const next = [...prev]
      for (const entry of incoming) {
        const key = logEntryKey(entry)
        if (!seen.has(key)) {
          seen.add(key)
          next.push(entry)
        }
      }
      return next.slice(-2000)
    })
  }, [])

  useEffect(() => {
    const socket = createReconnectingSocket({
      path: '/ws/logs',
      onMessage: (msg) => {
        if (msg.type === 'snapshot' && Array.isArray(msg.entries)) {
          setEntries(msg.entries)
        } else if (msg.type === 'log' && msg.entry) {
          appendEntries([msg.entry])
        }
      },
    })

    return () => socket.close()
  }, [appendEntries])

  const sources = useMemo(() => [...new Set(entries.map((entry) => entry.source).filter(Boolean))].sort(), [entries])

  // The selected source can age out of the ring buffer, so this falls back to all
  useEffect(() => {
    if (source !== 'all' && !sources.includes(source)) setSource('all')
  }, [sources, source])

  const searchTerm = search.trim().toLowerCase()
  const matched = useMemo(
    () => entries.filter((entry) => (source === 'all' || entry.source === source) && entry.message.toLowerCase().includes(searchTerm)),
    [entries, source, searchTerm],
  )
  const shown = useMemo(() => (level === 'all' ? matched : matched.filter((entry) => levelOf(entry) === level)), [matched, level])
  const days = useMemo(() => groupByDay(shown, (entry) => entry.timestamp, format.dayKey), [shown, format])

  const number = new Intl.NumberFormat(languageTag)
  const levelCount = (wanted: Level) => number.format(matched.filter((entry) => levelOf(entry) === wanted).length)

  return (
    <>
      <PageFilters slot={filters}>
        <Select fullWidth={false} aria-label={t('serverLogs.source')} value={source} onChange={(e) => setSource(e.target.value)}>
          <option value="all">{t('serverLogs.sourceAll')}</option>
          {sources.map((id) => (
            <option key={id} value={id}>{SOURCE_KEYS[id] ? t(SOURCE_KEYS[id]) : id}</option>
          ))}
        </Select>
        <Select fullWidth={false} aria-label={t('serverLogs.level')} value={level} onChange={(e) => setLevel(e.target.value as Level | 'all')}>
          <option value="all">{t('serverLogs.levelAll')}</option>
          {LEVELS.map((id) => (
            <option key={id} value={id}>{`${t(LEVEL_KEYS[id])} (${levelCount(id)})`}</option>
          ))}
        </Select>
      </PageFilters>

      <div className="theme-dark relative overflow-hidden rounded-control border border-line bg-scrim">
        <div className="flex items-center gap-3 border-b border-line-subtle px-3 py-1.5 focus-within:border-primary-edge-60">
          <input
            type="search"
            aria-label={t('serverLogs.searchPlaceholder')}
            placeholder={t('serverLogs.searchPlaceholder')}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="min-w-0 flex-1 bg-transparent py-1 text-sm text-white outline-none"
          />
          <span className="caption shrink-0 tabular-nums">
            {shown.length === 1 ? t('serverLogs.lineCountOne') : t('serverLogs.lineCount', { count: number.format(shown.length) })}
          </span>
        </div>
        <div ref={log.ref} onScroll={log.onScroll} tabIndex={0} className="h-[60vh] overflow-y-auto px-3 py-2 font-mono text-xs text-ink-80 outline-none">
          {entries.length > 0 && shown.length === 0 && <p className="caption font-sans">{t('serverLogs.empty')}</p>}
          {days.map((day) => (
            <div key={day.key}>
              <p className="caption pb-1 pt-2 font-sans">{dayLabel(day.key, format, t)}</p>
              {day.items.map((entry) => {
                const named = NAMED_LEVELS[levelOf(entry)]
                return (
                  <p key={logEntryKey(entry)} className="py-0.5 sm:grid sm:grid-cols-[5.5rem_minmax(0,1fr)]">
                    <span className="mr-2 text-ink-50 sm:mr-0">{format.formatClock(entry.timestamp)}</span>
                    <span className="whitespace-pre-wrap break-words">
                      {named && <span className={named}>{t(LEVEL_KEYS[levelOf(entry)])} </span>}
                      {entry.source !== 'backend' && <span className="text-ink-50">{entry.source} </span>}
                      {entry.message}
                    </span>
                  </p>
                )
              })}
            </div>
          ))}
        </div>
        {!log.stuck && (
          <Button size="sm" className="absolute bottom-3 right-4 bg-surface-2" onClick={() => log.setStuck(true)}>
            <FiArrowDown />
            {t('serverLogs.toEnd')}
          </Button>
        )}
      </div>
    </>
  )
}
