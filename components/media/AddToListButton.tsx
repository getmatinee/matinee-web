// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Adds or removes the current media item from the user's own lists on a detail page

'use client'

import { useCallback, useEffect, useState, type RefObject } from 'react'
import { Button } from '@/components/ui/Button'
import AddToCollectionButton from '@/components/media/AddToCollectionButton'
import { api } from '@/lib/api'
import { useTranslation } from '@/lib/i18n'

interface AddToListButtonProps {
  mediaId: string
  open?: boolean
  onOpenChange?: (open: boolean) => void
  fallbackAnchorRef?: RefObject<HTMLElement | null>
}

export default function AddToListButton({ mediaId, open, onOpenChange, fallbackAnchorRef }: AddToListButtonProps) {
  const { t } = useTranslation()
  const [inAny, setInAny] = useState(false)

  const fetchEntries = useCallback(async () => {
    const { data } = await api.get('/lists', { params: { media_id: mediaId } })
    // Lists shared by other users are view-only and no add target
    return (data.lists || []).filter((l: { owner: boolean }) => l.owner)
  }, [mediaId])

  useEffect(() => {
    let alive = true
    fetchEntries()
      .then((entries: Array<{ contains: boolean }>) => alive && setInAny(entries.some((entry) => entry.contains)))
      .catch(() => alive && setInAny(false))
    return () => {
      alive = false
    }
  }, [fetchEntries])

  return (
    <AddToCollectionButton
      inAny={inAny}
      onMembershipChange={(entries) => setInAny(entries.some((entry) => entry.contains))}
      fetchEntries={fetchEntries}
      addItem={(listId) => api.post(`/lists/${listId}/items`, { media_id: mediaId })}
      removeItem={(listId) => api.delete(`/lists/${listId}/items/${mediaId}`)}
      createEntry={async (name) => {
        const { data } = await api.post('/lists', { name })
        await api.post(`/lists/${data.id}/items`, { media_id: mediaId })
        return data
      }}
      trigger={({ ref, onClick, inAny }) => (
        <Button ref={ref} variant="ghost" size="xl" onClick={onClick}>
          {inAny ? t('addToList.inLists') : t('addToList.add')}
        </Button>
      )}
      labels={{
        empty: t('addToList.empty'),
        placeholder: t('addToList.newPlaceholder'),
        added: (name) => t('addToList.added', { name }),
        updateFailed: t('addToList.updateFailed'),
        createFailed: t('addToList.createFailed'),
      }}
      menuWidth={256}
      menuAlign="left"
      listMaxHeightClass="max-h-56"
      open={open}
      onOpenChange={onOpenChange}
      fallbackAnchorRef={fallbackAnchorRef}
    />
  )
}
