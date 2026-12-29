// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Image chooser of the metadata editors, a URL row above a grid of provider candidates
'use client'

import { useState } from 'react'
import Image from 'next/image'
import { useAssetSrc } from '@/lib/useAssetSrc'
import { useTranslation } from '@/lib/i18n'
import { Alert } from '@/components/ui/Alert'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'
import { Field } from '@/components/ui/Typography'

// Local candidates are /api/assets URLs of files in the media folder, shown through the asset token and sent back as they came
export interface ImageCandidate {
  url: string
  width?: number
  height?: number
  source?: 'local'
}

export function ImageCandidatePicker({
  images,
  aspect,
  applying,
  loading = false,
  error,
  emptyText,
  onApply,
}: {
  images: ImageCandidate[]
  aspect: 'video' | 'poster' | 'square'
  applying: string | null
  loading?: boolean
  error?: string
  emptyText?: string
  onApply: (url: string) => void
}) {
  const { t } = useTranslation()
  const [url, setUrl] = useState('')
  const trimmed = url.trim()
  const video = aspect === 'video'

  return (
    <div className="space-y-3">
      <Field as="div" label={t('mediaMetadata.applyImageUrl')}>
        <div className="flex flex-col sm:flex-row gap-2">
          <Input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://..." className="flex-1" />
          <Button
            variant="secondary"
            onClick={() => onApply(trimmed)}
            disabled={!trimmed || Boolean(applying)}
            loading={Boolean(trimmed) && applying === trimmed}
          >
            {t('mediaMetadata.applyImageUrlButton')}
          </Button>
        </div>
      </Field>
      {error && <Alert tone="danger">{error}</Alert>}
      {loading && <p className="caption">{t('common.loading')}</p>}
      {!loading && !error && images.length === 0 && emptyText && <p className="caption">{emptyText}</p>}
      {images.length > 0 && (
        <div className={`${video ? 'backdrop-thumb-grid' : 'poster-thumb-grid'} max-h-[50vh] overflow-y-auto`}>
          {images.map((img) => (
            <button
              key={img.url}
              type="button"
              onClick={() => onApply(img.url)}
              disabled={Boolean(applying)}
              className={`${video ? 'aspect-video' : aspect === 'square' ? 'aspect-square' : 'aspect-[2/3]'} relative rounded-card overflow-hidden bg-surface-2 hover:ring-2 hover:ring-primary-400 disabled:opacity-50 disabled:cursor-not-allowed`}
            >
              <CandidateImage candidate={img} />
              {img.source === 'local' && (
                <span className="theme-dark absolute inset-x-0 bottom-0 bg-scrim-70 px-2 py-1 text-xs text-white">
                  {t('metadataEditor.localImage')}
                </span>
              )}
              {applying === img.url && (
                <span className="theme-dark absolute inset-0 bg-scrim-70 flex items-center justify-center text-xs text-white">
                  {t('common.loading')}
                </span>
              )}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

function CandidateImage({ candidate }: { candidate: ImageCandidate }) {
  const local = candidate.source === 'local'
  const asset = useAssetSrc(local ? candidate.url : null, undefined, 480)
  const src = local ? asset.src : candidate.url
  if (!src) return null
  return <Image src={src} alt="" fill className="object-cover" unoptimized onError={local ? asset.onError : undefined} />
}
