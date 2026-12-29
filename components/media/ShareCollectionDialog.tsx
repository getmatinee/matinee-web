// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Share dialog for playlists and watchlist lists, which use the same shares endpoint shape

'use client'

import { useEffect, useState } from 'react'
import { api } from '@/lib/api'
import { useTranslation } from '@/lib/i18n'
import { useToast } from '@/lib/useToast'
import { useMinBusy } from '@/lib/useMinBusy'
import { Button } from '@/components/ui/Button'
import { Avatar } from '@/components/ui/Avatar'
import { Checkbox } from '@/components/ui/Checkbox'
import { Dialog } from '@/components/ui/Dialog'

interface ShareUser {
  id: string
  username: string
  email?: string
  shared: boolean
}

interface ShareCollectionDialogProps {
  open: boolean
  onClose: () => void
  basePath: '/playlists' | '/lists'
  targetId: string | null
}

export default function ShareCollectionDialog({ open, onClose, basePath, targetId }: ShareCollectionDialogProps) {
  const { t } = useTranslation()
  const toast = useToast()
  const [users, setUsers] = useState<ShareUser[]>([])
  const saveBusy = useMinBusy()

  useEffect(() => {
    if (!open || !targetId) return
    let cancelled = false
    setUsers([])
    api
      .get(`${basePath}/${targetId}/shares`)
      .then(({ data }) => {
        if (!cancelled) setUsers(data.users || [])
      })
      .catch(() => {
        if (cancelled) return
        toast.errorMessage(t('share.loadFailed'))
        onClose()
      })
    return () => {
      cancelled = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the toast and close handles are stable enough for the load-on-open effect
  }, [open, targetId, basePath])

  const save = () => {
    if (!targetId) return
    void saveBusy.run(async () => {
      try {
        await api.put(`${basePath}/${targetId}/shares`, {
          user_ids: users.filter((u) => u.shared).map((u) => u.id),
        })
        onClose()
        toast.successMessage(t('share.updated'))
      } catch {
        toast.errorMessage(t('share.saveFailed'))
      }
    })
  }

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={t('share.title')}
      size="sm"
      className="max-w-lg!"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button variant="primary" onClick={save} loading={saveBusy.busy}>
            {t('common.save')}
          </Button>
        </>
      }
    >
      <div className="space-y-1 max-h-96 -mx-2 overflow-y-auto">
        {users.length === 0 && <p className="body-secondary">{t('share.noOtherUsers')}</p>}
        {users.map((u) => (
          <label key={u.id} className="flex cursor-pointer items-center gap-3 rounded-control px-2 py-2 hover:bg-fill">
            <Avatar name={u.username} letters={2} size="md" />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-medium">{u.username}</span>
              {u.email && <span className="caption block truncate">{u.email}</span>}
            </span>
            <Checkbox
              checked={u.shared}
              onChange={() => setUsers((prev) => prev.map((x) => (x.id === u.id ? { ...x, shared: !x.shared } : x)))}
            />
          </label>
        ))}
      </div>
    </Dialog>
  )
}
