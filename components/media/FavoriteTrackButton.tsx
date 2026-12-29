// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Heart toggle for one music track, backed by the shared favorite-ids store so every mounted heart stays in sync

'use client'

import { useEffect, useRef, useState } from 'react'
import { FiHeart } from 'react-icons/fi'
import { IconButton } from '@/components/ui/Button'
import { useTranslation } from '@/lib/i18n'
import { useToast } from '@/lib/useToast'
import { toggleFavoriteTrack, useFavoriteTrackIds } from '@/lib/useFavoriteTracks'

interface FavoriteTrackButtonProps {
  mediaFileId: string
  className?: string
  iconClassName?: string
}

export default function FavoriteTrackButton({
  mediaFileId,
  className,
  iconClassName,
}: FavoriteTrackButtonProps) {
  const { t } = useTranslation()
  const toast = useToast()
  const { isFavorite } = useFavoriteTrackIds()
  const fav = isFavorite(mediaFileId)
  const [pulse, setPulse] = useState(false)
  const pulseTimer = useRef<number | null>(null)

  useEffect(
    () => () => {
      if (pulseTimer.current) window.clearTimeout(pulseTimer.current)
    },
    []
  )

  const onToggle = async (e: React.MouseEvent) => {
    e.preventDefault()
    e.stopPropagation()
    setPulse(true)
    if (pulseTimer.current) window.clearTimeout(pulseTimer.current)
    pulseTimer.current = window.setTimeout(() => setPulse(false), 200)
    try {
      await toggleFavoriteTrack(mediaFileId)
    } catch {
      toast.error('favorites.updateFailed')
    }
  }

  return (
    <IconButton
      variant="ghost"
      onClick={onToggle}
      title={fav ? t('favorites.remove') : t('favorites.add')}
      className={className}
    >
      <FiHeart
        className={`${iconClassName || 'w-4 h-4'} transition-transform duration-200 ease-out ${
          pulse ? 'scale-125' : 'scale-100'
        } ${fav ? 'fill-current text-primary-300' : ''}`}
      />
    </IconButton>
  )
}
