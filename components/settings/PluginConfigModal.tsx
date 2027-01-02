// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Configuration dialog of one installed plugin with its manifest fields, hooks and the plugin log
'use client'

import { useCallback, useEffect, useState } from 'react'
import { api } from '@/lib/api'
import { createReconnectingSocket } from '@/lib/ws'
import { useDateTimeFormat, useTranslation } from '@/lib/i18n'
import { useToast } from '@/lib/useToast'
import { useConfirm } from '@/contexts/ConfirmContext'
import { apiErrorStatus, getApiErrorMessage } from '@/lib/apiError'
import { isMaskedSecret } from '@/lib/maskedSecret'
import { optionalNumber } from '@/lib/numberRange'
import { configSections } from '@/lib/pluginSections'
import { entryTitle, listEntries, patchEntry, savableEntries, type ListEntry } from '@/lib/pluginList'
import { safeRedirect } from '@/lib/safeRedirect'
import { nextSecretValue } from '@/lib/secretField'
import { useStickToBottom } from '@/lib/useStickToBottom'
import { blurOnEnter, useAutosave } from '@/lib/useAutosave'
import { Field, SectionHeading } from '@/components/ui/Typography'
import { Button } from '@/components/ui/Button'
import { Input, Select } from '@/components/ui/Input'
import { SecretInput } from '@/components/ui/SecretInput'
import { CheckboxField } from '@/components/ui/CheckboxField'
import { Spinner } from '@/components/ui/Spinner'
import { ProgressBar } from '@/components/ui/ProgressBar'
import { LogPane } from '@/components/ui/LogPane'
import { Dialog } from '@/components/ui/Dialog'
import { ActionRow, FieldRow, RowGroup } from '@/components/ui/PagedDialog'
import { DisclosureRow } from '@/components/ui/Disclosure'
import { PluginConfigList } from '@/components/settings/PluginConfigList'
import { pluginByline } from '@/components/settings/PluginRow'
import { PluginUserMatch, type MatchData } from '@/components/settings/PluginUserMatch'

const OPTION_DEBOUNCE_MS = 500

export interface ConfigField {
  key: string
  label: string
  type?: string
  required?: boolean
  description?: string
  action?: string
  options_hook?: string
  status_hook?: string
  placeholder?: string
  fields?: ConfigField[]
  add_label?: string
  remove_hook?: string
  remove_confirm?: string
  collapsed?: boolean
}

export interface InstalledPlugin {
  plugin_id: string
  name: string
  version: string
  registry_url: string
  enabled: boolean
  manifest: {
    description?: string
    author?: string
    homepage?: string
    icon_url?: string
    scopes?: string[]
    config?: ConfigField[]
  }
  config: Record<string, any>
  status: { state: string; last_error?: string }
}

// Where the fields of the dialog or of one list entry read and save. The item is the id its hooks are called with, and a field alone in its section leaves its label to the heading
interface FieldScope {
  alone?: boolean
  list?: string
  item?: string
  values: Record<string, any>
  saved?: Record<string, any>
  live: boolean
  edit: (patch: Record<string, unknown>) => void
  commit: (patch: Record<string, unknown>, debounceMs?: number) => void
}

interface HookRow {
  field: ConfigField
  list?: string
  item?: string
}

function fieldPath(key: string, list?: string, item?: string) {
  return [list, item, key].filter(Boolean).join('/')
}

export function PluginConfigModal({
  plugin,
  onClose,
  onRefresh,
}: {
  plugin: InstalledPlugin
  onClose: () => void
  onRefresh: () => Promise<unknown>
}) {
  const { t } = useTranslation()
  const { formatLogTimestamp } = useDateTimeFormat()
  const toast = useToast()
  const confirm = useConfirm()
  const fields = plugin.manifest.config || []
  const savedEntries = (list: string) => listEntries(plugin.config?.[list])
  const entryIds = fields.flatMap((field) => (field.type === 'list' ? savedEntries(field.key).map((entry) => entry.id) : [])).join(',')
  const [logs, setLogs] = useState<{ timestamp: string; line: string }[]>([])
  const [options, setOptions] = useState<Record<string, { value: string; label: string }[]>>({})
  const [matchData, setMatchData] = useState<Record<string, MatchData>>({})
  const [infos, setInfos] = useState<Record<string, { text: string; busy?: boolean; progress?: number }>>({})
  const [hiddenFields, setHiddenFields] = useState<string[]>([])
  const [hookBusy, setHookBusy] = useState<string | null>(null)
  const [unfolded, setUnfolded] = useState<string[]>([])
  const log = useStickToBottom<HTMLPreElement>(logs)

  const hooksAvailable = plugin.enabled && plugin.status.state === 'running'
  const hookUrl = (name: string, item?: string) =>
    `/plugins/${plugin.plugin_id}/hook/${name}${item ? `?item=${encodeURIComponent(item)}` : ''}`

  useEffect(() => {
    const socket = createReconnectingSocket({
      path: `/ws/plugins/${plugin.plugin_id}/logs`,
      onMessage: (msg) => {
        if (msg.type === 'snapshot' && Array.isArray(msg.lines)) {
          setLogs(msg.lines)
        } else if (msg.type === 'log' && typeof msg.line === 'string') {
          setLogs((prev) => [...prev, { timestamp: msg.timestamp, line: msg.line }].slice(-200))
        }
      },
    })
    return () => socket.close()
  }, [plugin.plugin_id])

  // Status rows poll so a running job shows live progress, while option data refreshes only on open and after actions
  const refreshStatus = useCallback(async () => {
    if (!hooksAvailable) return true
    const hide = new Set<string>()
    const rows = fields.flatMap<HookRow>((field) =>
      field.type === 'list'
        ? savedEntries(field.key).flatMap(({ id }) => (field.fields || []).map((row) => ({ field: row, list: field.key, item: id })))
        : [{ field }],
    )
    for (const { field, list, item } of rows) {
      if (field.type === 'info' && field.status_hook) {
        const path = fieldPath(field.key, list, item)
        try {
          const { data } = await api.get(hookUrl(field.status_hook, item))
          setInfos((prev) => ({ ...prev, [path]: { text: data.text || '', busy: data.busy, progress: data.progress } }))
          if (Array.isArray(data.hide)) for (const key of data.hide) hide.add(fieldPath(key, list, item))
        } catch (error) {
          if (apiErrorStatus(error) === 401) return false
          setInfos((prev) => ({ ...prev, [path]: { text: getApiErrorMessage(error, t('plugins.hookUnavailable')) } }))
        }
      }
    }
    setHiddenFields(Array.from(hide))
    return true
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [plugin.plugin_id, hooksAvailable, entryIds])

  const refreshHooks = useCallback(async () => {
    if (!hooksAvailable) return
    const rows = fields.flatMap<HookRow>((field) =>
      field.type === 'list' ? (field.fields || []).map((row) => ({ field: row, list: field.key })) : [{ field }],
    )
    for (const { field, list } of rows) {
      if ((field.type === 'multiselect' || field.type === 'select') && field.options_hook) {
        const path = fieldPath(field.key, list)
        try {
          const { data } = await api.get(hookUrl(field.options_hook))
          setOptions((prev) => ({ ...prev, [path]: data.options || [] }))
        } catch (error) {
          setOptions((prev) => ({ ...prev, [path]: [] }))
          setInfos((prev) => ({ ...prev, [path]: { text: getApiErrorMessage(error, t('plugins.hookUnavailable')) } }))
        }
      }
      if (field.type === 'usermatch' && field.options_hook) {
        try {
          const { data } = await api.get(hookUrl(field.options_hook))
          setMatchData((prev) => ({
            ...prev,
            [field.key]: { remote: data.remote || [], local: data.local || [], suggested: data.suggested || {} },
          }))
        } catch (error) {
          setInfos((prev) => ({ ...prev, [field.key]: { text: getApiErrorMessage(error, t('plugins.hookUnavailable')) } }))
        }
      }
    }
    await refreshStatus()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [plugin.plugin_id, hooksAvailable, refreshStatus])

  // Options and status rows come from the reloaded plugin, so they are asked again after each save
  const { draft, reset, edit, commit, flush } = useAutosave<Record<string, any>>({
    save: async (patch) => {
      const { data } = await api.put(`/admin/plugins/${plugin.plugin_id}/config`, patch)
      if (data?.load_error) toast.errorMessage(String(data.load_error))
    },
    onSaved: async () => {
      await Promise.all([onRefresh(), refreshHooks()])
    },
  })
  useEffect(() => {
    reset(plugin.config || {})
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [plugin.plugin_id, reset])
  const values = draft ?? {}

  useEffect(() => {
    refreshHooks()
  }, [refreshHooks])

  useEffect(() => {
    let stopped = false
    let asking = false
    const tick = async () => {
      if (stopped || asking || document.hidden) return
      asking = true
      if ((await refreshStatus()) === false) stopped = true
      asking = false
    }
    const timer = setInterval(tick, 5000)
    return () => clearInterval(timer)
  }, [refreshStatus])

  const runAction = async (field: ConfigField, scope: FieldScope) => {
    if (!field.action) return
    setHookBusy(fieldPath(field.key, scope.list, scope.item))
    try {
      // Every save reloads the plugin, so the hook waits until the pending change has reached it
      await flush()
      const { data } = await api.post(hookUrl(field.action, scope.item))
      const redirect = typeof data?.redirect === 'string' ? safeRedirect(data.redirect, window.location.href) : null
      if (redirect) {
        window.location.href = redirect
        return
      }
      if (data?.message) toast.successMessage(data.message)
      if (data?.config && typeof data.config === 'object') commit(data.config)
      await refreshHooks()
    } catch (error) {
      toast.errorMessage(getApiErrorMessage(error, t('plugins.hookFailed')))
    } finally {
      setHookBusy(null)
    }
  }

  const commitEntries = (field: ConfigField, entries: ListEntry[], debounceMs?: number) => {
    commit({ [field.key]: savableEntries(entries, savedEntries(field.key)) }, debounceMs)
    edit({ [field.key]: entries })
  }

  const removeEntry = async (field: ConfigField, entry: ListEntry) => {
    const rest = () => listEntries(values[field.key]).filter((other) => other.id !== entry.id)
    if (!savedEntries(field.key).some((saved) => saved.id === entry.id)) {
      edit({ [field.key]: rest() })
      return
    }
    const confirmed = await confirm({
      title: t('plugins.removeEntry', { name: entryTitle(entry, field.fields || []) || t('plugins.newEntry') }),
      message: field.remove_confirm,
      confirmLabel: t('common.remove'),
      tone: 'danger',
    })
    if (!confirmed) return
    setHookBusy(fieldPath(entry.id, field.key))
    try {
      await flush()
      if (field.remove_hook) await api.post(hookUrl(field.remove_hook, entry.id))
      commitEntries(field, rest())
      await flush()
    } catch (error) {
      toast.errorMessage(getApiErrorMessage(error, t('plugins.hookFailed')))
    } finally {
      setHookBusy(null)
    }
  }

  const renderList = (field: ConfigField) => {
    const entries = listEntries(values[field.key])
    const nested = field.fields || []
    const statusField = nested.find((row) => row.type === 'info')
    const isSaved = (id: string) => savedEntries(field.key).some((saved) => saved.id === id)
    return (
      <PluginConfigList
        key={field.key}
        label={field.label || field.key}
        description={field.description}
        addLabel={field.add_label || t('common.add')}
        entries={entries}
        summarize={(entry) => ({
          title: entryTitle(entry, nested),
          status: (statusField && infos[fieldPath(statusField.key, field.key, entry.id)]?.text) || '',
        })}
        removing={entries.find((entry) => hookBusy === fieldPath(entry.id, field.key))?.id ?? null}
        removeBlocked={(entry) => Boolean(field.remove_hook) && isSaved(entry.id) && !hooksAvailable}
        onAdd={(entry) => edit({ [field.key]: [...entries, entry] })}
        onRemove={(entry) => void removeEntry(field, entry)}
      >
        {(entry) => {
          const saved = savedEntries(field.key).find((other) => other.id === entry.id)
          const scope: FieldScope = {
            list: field.key,
            item: entry.id,
            values: entry,
            saved,
            live: hooksAvailable && saved !== undefined,
            edit: (patch) => edit({ [field.key]: patchEntry(entries, entry.id, patch) }),
            commit: (patch, debounceMs) => commitEntries(field, patchEntry(entries, entry.id, patch), debounceMs),
          }
          return nested.map((row) => (saved || (row.type !== 'info' && row.type !== 'button') ? renderField(row, scope) : null))
        }}
      </PluginConfigList>
    )
  }

  const renderField = (field: ConfigField, scope: FieldScope) => {
    const { values, edit, commit, live } = scope
    const path = fieldPath(field.key, scope.list, scope.item)
    const optionsPath = fieldPath(field.key, scope.list)
    if (hiddenFields.includes(path)) return null
    if (field.type === 'list') return renderList(field)
    const label = field.label || field.key
    const info = infos[path]
    const commitField = (next: unknown, debounceMs?: number) => commit({ [field.key]: next }, debounceMs)
    const commitTyped = () => commit({ [field.key]: values[field.key] })

    if (field.type === 'boolean') {
      return (
        <CheckboxField
          key={field.key}
          variant="row"
          className="py-3"
          label={label}
          description={field.description}
          checked={Boolean(values[field.key])}
          onChange={(e) => commitField(e.target.checked)}
        />
      )
    }

    if (field.type === 'button') {
      return (
        <ActionRow key={field.key} label={label} hint={field.description}>
          <Button variant="secondary" size="sm" onClick={() => runAction(field, scope)} loading={hookBusy === path} disabled={!live}>
            {field.placeholder || t('common.start')}
          </Button>
        </ActionRow>
      )
    }

    if (field.type === 'info') {
      return (
        <FieldRow key={field.key} label={label} hint={field.description}>
          <span className="body-secondary flex items-start gap-2 sm:pt-2.5">
            {info?.busy && <Spinner size="sm" className="mt-0.5 shrink-0" />}
            <span className="min-w-0 whitespace-pre-line break-words">
              {!hooksAvailable ? t('plugins.hookUnavailable') : info === undefined ? t('common.loading') : info.text}
            </span>
          </span>
          {typeof info?.progress === 'number' && <ProgressBar value={info.progress} className="mt-2" />}
        </FieldRow>
      )
    }

    if (field.type === 'usermatch') {
      return (
        <Field key={field.key} as="div" className="py-2" label={scope.alone ? undefined : label} hint={field.description}>
          {!hooksAvailable ? (
            <p className="caption">{t('plugins.hookUnavailable')}</p>
          ) : matchData[field.key] === undefined ? (
            <p className="caption">{info?.text || t('common.loading')}</p>
          ) : (
            <PluginUserMatch
              data={matchData[field.key]}
              value={values[field.key]}
              onChange={(next) => commitField(next, OPTION_DEBOUNCE_MS)}
            />
          )}
        </Field>
      )
    }

    if (field.type === 'select') {
      const chosen = values[field.key] ?? ''
      const choices = options[optionsPath] ?? []
      return (
        <FieldRow key={field.key} label={label} hint={field.description}>
          <Select value={chosen} disabled={!hooksAvailable} onChange={(e) => commitField(e.target.value)}>
            <option value="">{t('plugins.nothingSelected')}</option>
            {choices.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
            {chosen && !choices.some((option) => option.value === chosen) && <option value={chosen}>{chosen}</option>}
          </Select>
        </FieldRow>
      )
    }

    if (field.type === 'multiselect') {
      const selected: string[] = Array.isArray(values[field.key]) ? values[field.key] : []
      const fieldOptions = options[optionsPath]
      const orphanValues = selected.filter((v) => !(fieldOptions || []).some((o) => o.value === v))
      const toggleOption = (v: string) =>
        commitField(selected.includes(v) ? selected.filter((x) => x !== v) : [...selected, v], OPTION_DEBOUNCE_MS)
      return (
        <Field key={field.key} as="div" className="py-2" label={scope.alone ? undefined : label} hint={field.description}>
          {!hooksAvailable ? (
            <p className="caption">{t('plugins.hookUnavailable')}</p>
          ) : fieldOptions === undefined ? (
            <p className="caption">{t('common.loading')}</p>
          ) : fieldOptions.length === 0 && orphanValues.length === 0 ? (
            <p className="caption">{info?.text || t('plugins.optionsEmpty')}</p>
          ) : (
            <ul className="max-h-44 divide-y divide-line-subtle overflow-y-auto">
              {fieldOptions.map((option) => (
                <li key={option.value}>
                  <CheckboxField
                    className="py-1.5"
                    labelClassName="truncate"
                    label={option.label}
                    checked={selected.includes(option.value)}
                    onChange={() => toggleOption(option.value)}
                  />
                </li>
              ))}
              {orphanValues.map((value) => (
                <li key={value}>
                  <CheckboxField
                    className="py-1.5"
                    labelTone="muted"
                    labelClassName="truncate"
                    label={value}
                    checked
                    onChange={() => toggleOption(value)}
                  />
                </li>
              ))}
            </ul>
          )}
        </Field>
      )
    }

    if (field.type === 'password') {
      return (
        <FieldRow key={field.key} label={label} hint={field.description}>
          <SecretInput
            value={isMaskedSecret(values[field.key]) ? '' : (values[field.key] ?? '')}
            stored={isMaskedSecret(values[field.key])}
            placeholder={field.placeholder}
            onChange={(e) => edit({ [field.key]: nextSecretValue(e.target.value, scope.saved?.[field.key]) })}
            onBlur={commitTyped}
            onKeyDown={blurOnEnter}
            onClear={() => commitField(null)}
          />
        </FieldRow>
      )
    }

    return (
      <FieldRow key={field.key} label={label} hint={field.description}>
        <Input
          type={field.type === 'number' ? 'number' : 'text'}
          value={values[field.key] ?? ''}
          placeholder={field.placeholder}
          onChange={(e) => edit({ [field.key]: field.type === 'number' ? optionalNumber(e.target.value) : e.target.value })}
          onBlur={commitTyped}
          onKeyDown={blurOnEnter}
        />
      </FieldRow>
    )
  }

  const sections = configSections(fields)
  const top: FieldScope = { values, saved: plugin.config, live: hooksAvailable, edit, commit }

  return (
    <Dialog
      open
      onClose={onClose}
      label={plugin.name}
      title={
        <div className="flex flex-wrap items-baseline gap-x-3">
          <SectionHeading>{plugin.name}</SectionHeading>
          <span className="caption">{pluginByline(plugin.version, plugin.manifest.author, t)}</span>
        </div>
      }
      size="md"
    >
      <div className="space-y-6">
        {fields.length > 0 && (
          <div>
            {sections.map(({ head, rows }, index) => {
              if (!head?.collapsed) {
                return (
                  <RowGroup key={index} title={head?.label} hint={head?.description}>
                    {rows.map((field) => renderField(field, { ...top, alone: Boolean(head) && rows.length === 1 }))}
                  </RowGroup>
                )
              }
              const open = unfolded.includes(head.key)
              return (
                <div key={index} className="-mx-2 mt-6 border-t border-line-subtle pt-1">
                  <DisclosureRow
                    open={open}
                    onClick={() => setUnfolded((now) => (open ? now.filter((key) => key !== head.key) : [...now, head.key]))}
                  >
                    <span className="text-sm font-medium">{head.label}</span>
                  </DisclosureRow>
                  {open && <div className="px-2">{rows.map((field) => renderField(field, top))}</div>}
                </div>
              )
            })}
          </div>
        )}

        {(logs.length > 0 || fields.length === 0) && (
          <RowGroup title={t('plugins.logs')}>
            <LogPane ref={log.ref} onScroll={log.onScroll}>
              {logs.length === 0 ? (
                <span className="text-ink-50">{t('plugins.noLogs')}</span>
              ) : (
                logs.map((entry, idx) => (
                  <span key={idx} className="block">
                    <span className="text-ink-50">{formatLogTimestamp(entry.timestamp)} </span>
                    {entry.line}
                  </span>
                ))
              )}
            </LogPane>
          </RowGroup>
        )}
      </div>
    </Dialog>
  )
}
