// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// The cast of a movie or series as a rail of portraits, each opening the person's page

'use client'

import Image from 'next/image'
import Link from 'next/link'
import MediaHubRow from '@/components/media/MediaHubRow'
import { resolveAssetUrl } from '@/lib/api'
import { useTranslation } from '@/lib/i18n'
import { personDetailPath } from '@/lib/mediaRoutes'
import type { CastMember } from '@/lib/useMediaExtended'

export default function CastRail({ cast }: { cast: CastMember[] }) {
  const { t } = useTranslation()
  if (cast.length === 0) return null
  return (
    <MediaHubRow title={t('mediaExtra.cast')}>
      {cast.map((member) => {
        const image = resolveAssetUrl(member.profile_url)
        return (
          <Link key={member.person_id} href={personDetailPath(member.person_id)} className="group w-32 shrink-0">
            <div className="relative aspect-[2/3] w-full overflow-hidden rounded-card bg-fill-2">
              {image ? (
                <Image src={image} alt="" fill sizes="128px" className="object-cover" unoptimized />
              ) : (
                <div className="absolute inset-0 flex items-center justify-center text-3xl text-ink-30">
                  {member.name.charAt(0)}
                </div>
              )}
            </div>
            <p className="mt-2 text-sm font-semibold leading-snug line-clamp-2 group-hover:text-primary-300">{member.name}</p>
            {member.character && <p className="caption line-clamp-1">{member.character}</p>}
          </Link>
        )
      })}
    </MediaHubRow>
  )
}
