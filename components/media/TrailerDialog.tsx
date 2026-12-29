// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Plays a trailer from YouTube or Vimeo. Kids mode hides the link to the site
'use client'

import { FiExternalLink } from 'react-icons/fi'
import { Dialog } from '@/components/ui/Dialog'
import { trailerEmbed, trailerSite } from '@/lib/extras'
import { useTranslation } from '@/lib/i18n'

// Without allow-popups and allow-top-navigation the logo and the title inside the player open nothing
const KEPT_INSIDE = 'allow-scripts allow-same-origin allow-presentation'

export default function TrailerDialog({ url, title, inAppOnly, onClose }: { url: string | null; title: string; inAppOnly: boolean; onClose: () => void }) {
  const { t } = useTranslation()
  if (!url) return null
  const embed = trailerEmbed(url)
  return (
    <Dialog open onClose={onClose} title={title} size="xl">
      {embed && (
        <div className="aspect-video w-full overflow-hidden rounded-control bg-black">
          {/* YouTube refuses a player that sends no referrer, and the origin alone is all it gets */}
          <iframe
            src={embed}
            title={title}
            className="h-full w-full"
            allow="autoplay; encrypted-media; fullscreen; picture-in-picture"
            allowFullScreen
            referrerPolicy="strict-origin-when-cross-origin"
            sandbox={inAppOnly ? KEPT_INSIDE : undefined}
          />
        </div>
      )}
      {!inAppOnly && (
        <a href={url} target="_blank" rel="noopener noreferrer" className="mt-4 inline-flex items-center gap-2 text-sm font-semibold text-primary-300 hover:text-primary-200">
          <FiExternalLink className="h-4 w-4" aria-hidden />
          {t('extras.watchTrailerOn', { site: trailerSite(url) })}
        </a>
      )}
    </Dialog>
  )
}
