// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// The profile picture row of the account settings, where an account uploads a picture or removes it
'use client'

import { useRef, useState } from 'react'
import { api } from '@/lib/api'
import { getApiErrorMessage } from '@/lib/apiError'
import { useTranslation } from '@/lib/i18n'
import { useToast } from '@/lib/useToast'
import { Avatar } from '@/components/ui/Avatar'
import { Button } from '@/components/ui/Button'

export default function ProfilePicture({
  url,
  username,
  fullName,
  onChange,
}: {
  url: string | null
  username: string
  fullName: string
  onChange: (url: string | null) => void
}) {
  const { t } = useTranslation()
  const toast = useToast()
  const input = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)

  const upload = async (file: File) => {
    setBusy(true)
    try {
      const form = new FormData()
      form.append('image', file)
      const { data } = await api.post('/me/avatar', form, { headers: { 'Content-Type': 'multipart/form-data' } })
      onChange(typeof data?.avatar_url === 'string' ? data.avatar_url : null)
    } catch (error) {
      toast.errorMessage(getApiErrorMessage(error, t('userSettings.pictureUploadFailed')))
    } finally {
      setBusy(false)
      if (input.current) input.current.value = ''
    }
  }

  const remove = async () => {
    setBusy(true)
    try {
      await api.delete('/me/avatar')
      onChange(null)
    } catch {
      toast.error('userSettings.pictureRemoveFailed')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-3 pb-4 pt-2">
      <Avatar url={url} name={username} letters={2} size="xl" />
      <div className="min-w-0 flex-1">
        <p className="truncate text-lg font-semibold tracking-tight">{fullName || username}</p>
        {fullName && <p className="caption truncate">{username}</p>}
      </div>
      <input
        ref={input}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0]
          if (file) void upload(file)
        }}
      />
      <div className="flex flex-wrap gap-2">
        {url && (
          <Button variant="ghost" size="sm" onClick={() => void remove()} disabled={busy}>
            {t('userSettings.removePicture')}
          </Button>
        )}
        <Button variant="secondary" size="sm" onClick={() => input.current?.click()} loading={busy}>
          {t('userSettings.changePicture')}
        </Button>
      </div>
    </div>
  )
}
