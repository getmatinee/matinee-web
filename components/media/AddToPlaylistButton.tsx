// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Icon trigger that toggles a track in the user's playlists and fills in while it sits in at least one

'use client'

import { FiCheck, FiPlus } from 'react-icons/fi'
import { IconButton } from '@/components/ui/Button'
import AddToCollectionButton, { CollectionEntry } from '@/components/media/AddToCollectionButton'
import { api } from '@/lib/api'
import { useTranslation } from '@/lib/i18n'
import { markPlaylisted, unmarkPlaylisted, usePlaylistedTracks } from '@/lib/usePlaylistedTracks'

interface Playlist extends CollectionEntry {
  owner: boolean
}

interface AddToPlaylistButtonProps {
  mediaFileId: string
  className?: string
  title?: string
  trapFocus?: boolean
}

export default function AddToPlaylistButton({ mediaFileId, className, title, trapFocus }: AddToPlaylistButtonProps) {
  const { t } = useTranslation()
  const { isPlaylisted } = usePlaylistedTracks()

  return (
    <AddToCollectionButton
      inAny={isPlaylisted(mediaFileId)}
      trapFocus={trapFocus}
      fetchEntries={async () => {
        const { data } = await api.get('/playlists', { params: { media_file_id: mediaFileId } })
        return (data.playlists || []).filter((p: Playlist) => p.owner)
      }}
      addItem={(playlistId) => api.post(`/playlists/${playlistId}/tracks`, { media_file_id: mediaFileId })}
      removeItem={(playlistId) => api.delete(`/playlists/${playlistId}/tracks/${mediaFileId}`)}
      createEntry={async (name) => {
        const { data } = await api.post('/playlists', { name })
        await api.post(`/playlists/${data.id}/tracks`, { media_file_id: mediaFileId })
        return data
      }}
      onMembershipChange={(entries) => {
        if (entries.some((e) => e.contains)) markPlaylisted(mediaFileId)
        else unmarkPlaylisted(mediaFileId)
      }}
      trigger={({ ref, onClick, inAny }) => (
        <IconButton
          ref={ref}
          variant="ghost"
          onClick={onClick}
          title={title || t('player.addToPlaylist')}
          className={`${inAny ? 'text-primary-300' : ''} ${className ?? ''}`}
        >
          {inAny ? <FiCheck /> : <FiPlus />}
        </IconButton>
      )}
      labels={{
        empty: t('playlists.empty'),
        placeholder: t('playlists.newPlaceholder'),
        added: (name) => t('addToList.added', { name }),
        updateFailed: t('common.changeSaveFailed'),
        createFailed: t('common.changeSaveFailed'),
        createTitle: t('common.create'),
      }}
      menuWidth={224}
      listMaxHeightClass="max-h-48"
    />
  )
}
