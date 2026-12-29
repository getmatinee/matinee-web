// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Password-confirmed delete dialog of the admin file browser, with a count and size summary for directories

'use client'

import { FormEvent, useEffect, useState } from 'react'
import { api } from '@/lib/api'
import { apiErrorStatus } from '@/lib/apiError'
import { formatBytes } from '@/lib/format'
import { useTranslation } from '@/lib/i18n'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'
import { Field } from '@/components/ui/Typography'
import { Dialog } from '@/components/ui/Dialog'

interface FileDeleteDialogProps {
  path: string
  name: string
  isDir: boolean
  onClose: () => void
  onDeleted: () => void
}

interface StatResult {
  is_dir: boolean
  items: number
  total_size: number
  items_truncated: boolean
}

export default function FileDeleteDialog({ path, name, isDir, onClose, onDeleted }: FileDeleteDialogProps) {
  const { t } = useTranslation()
  const [stat, setStat] = useState<StatResult | null>(null)
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (!isDir) return
    api
      .get('/admin/files/stat', { params: { path } })
      .then(({ data }) => setStat(data))
      .catch(() => setStat(null))
  }, [path, isDir])

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (!password || busy) return
    setBusy(true)
    setError(null)
    try {
      await api.delete('/admin/files', { data: { path, password } })
      onDeleted()
    } catch (err: unknown) {
      const status = apiErrorStatus(err)
      if (status === 401) setError(t('fileBrowser.passwordIncorrect'))
      else if (status === 429) setError(t('errors.tooManyAttempts'))
      else setError(t('fileBrowser.deleteFailed'))
      setBusy(false)
    }
  }

  return (
    <Dialog
      open
      onClose={onClose}
      title={t('fileBrowser.deleteConfirmTitle')}
      size="md"
      className="max-w-lg!"
      compact
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button type="submit" form="file-delete-form" variant="danger-solid" disabled={!password || busy}>
            {t('common.delete')}
          </Button>
        </>
      }
    >
      <form id="file-delete-form" onSubmit={submit} className="space-y-4">
        <div className="body-secondary break-words">
          <p>{t(isDir ? 'fileBrowser.deleteConfirmDir' : 'fileBrowser.deleteConfirmFile', { name })}</p>
          {isDir && stat && (
            <p className="mt-1">
              {t('fileBrowser.deleteItemCount', {
                count: `${stat.items}${stat.items_truncated ? '+' : ''}`,
                size: formatBytes(stat.total_size),
              })}
            </p>
          )}
        </div>

        <div>
          <Field label={t('fileBrowser.enterPassword')}>
            <Input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoFocus
              autoComplete="current-password"
            />
          </Field>
          {error && <p className="mt-1.5 text-sm text-danger-300">{error}</p>}
        </div>
      </form>
    </Dialog>
  )
}
