// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Name of a file or folder as a field, opened with everything before the extension selected
'use client'

import { useState } from 'react'
import { api } from '@/lib/api'
import { getApiErrorMessage } from '@/lib/apiError'
import { changesExtension, stemLength } from '@/lib/fileList'
import { useTranslation } from '@/lib/i18n'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'
import { Hint } from '@/components/ui/Typography'

export function RenameField({
  path,
  name,
  isDir,
  onCancel,
  onRenamed,
}: {
  path: string
  name: string
  isDir: boolean
  onCancel: () => void
  onRenamed: (path: string) => void
}) {
  const { t } = useTranslation()
  const [draft, setDraft] = useState(name)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const typed = draft.trim()

  const save = async () => {
    if (!typed || busy) return
    if (typed === name) return onCancel()
    setBusy(true)
    try {
      const { data } = await api.patch('/admin/files', { path, name: typed })
      onRenamed(data.path)
    } catch (err) {
      setError(getApiErrorMessage(err, t('fileBrowser.renameFailed'), t))
      setBusy(false)
    }
  }

  return (
    <form
      className="w-full space-y-3"
      onSubmit={(e) => {
        e.preventDefault()
        void save()
      }}
    >
      <div>
        <Input
          autoFocus
          value={draft}
          onChange={(e) => {
            setDraft(e.target.value)
            setError('')
          }}
          onFocus={(e) => e.target.setSelectionRange(0, isDir ? name.length : stemLength(name))}
          onKeyDown={(e) => {
            if (e.key !== 'Escape') return
            e.stopPropagation()
            onCancel()
          }}
          aria-label={t('common.name')}
          aria-invalid={Boolean(error)}
          spellCheck={false}
          autoComplete="off"
          className="text-sm"
        />
        {error ? (
          <p role="alert" className="mt-1.5 text-sm text-danger-300">{error}</p>
        ) : (
          !isDir && typed && changesExtension(name, typed) && <Hint>{t('fileBrowser.extensionChanges')}</Hint>
        )}
      </div>
      <div className="flex gap-2">
        <Button type="submit" variant="primary" size="sm" loading={busy} disabled={!typed}>{t('common.rename')}</Button>
        <Button variant="secondary" size="sm" onClick={onCancel} disabled={busy}>{t('common.cancel')}</Button>
      </div>
    </form>
  )
}
