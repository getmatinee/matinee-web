// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Preview of one file of the media folder, images as blobs and text with a small XML and NFO highlighter
'use client'

import { ReactNode, useEffect, useState } from 'react'
import { api } from '@/lib/api'
import { apiErrorStatus } from '@/lib/apiError'
import { fileExtension } from '@/lib/fileList'
import { useTranslation } from '@/lib/i18n'

function highlightXml(src: string): ReactNode[] {
  const out: ReactNode[] = []
  const re = /<!--[\s\S]*?-->|<[^>]*>/g
  let last = 0
  let key = 0
  let match: RegExpExecArray | null
  while ((match = re.exec(src))) {
    if (match.index > last) out.push(src.slice(last, match.index))
    const tag = match[0]
    if (tag.startsWith('<!--')) {
      out.push(
        <span key={key++} className="text-ink-40 italic">
          {tag}
        </span>
      )
    } else {
      out.push(<TagSpan key={key++} tag={tag} />)
    }
    last = re.lastIndex
  }
  if (last < src.length) out.push(src.slice(last))
  return out
}

function TagSpan({ tag }: { tag: string }) {
  const m = /^(<[/?]?)([\w:.-]*)([\s\S]*?)([/?]?>)$/.exec(tag)
  if (!m) return <span className="text-primary-300">{tag}</span>
  const [, open, name, attrs, close] = m
  const parts: ReactNode[] = []
  const attrRe = /([\w:.-]+)(=)("[^"]*"|'[^']*')/g
  let last = 0
  let key = 0
  let am: RegExpExecArray | null
  while ((am = attrRe.exec(attrs))) {
    if (am.index > last) parts.push(attrs.slice(last, am.index))
    parts.push(
      <span key={key++} className="text-success-300">
        {am[1]}
      </span>,
      <span key={key++} className="text-ink-40">
        {am[2]}
      </span>,
      <span key={key++} className="text-warning-300">
        {am[3]}
      </span>
    )
    last = attrRe.lastIndex
  }
  if (last < attrs.length) parts.push(attrs.slice(last))
  return (
    <>
      <span className="text-ink-40">{open}</span>
      <span className="text-primary-300">{name}</span>
      {parts}
      <span className="text-ink-40">{close}</span>
    </>
  )
}

export function FilePreview({ path, name }: { path: string; name: string }) {
  const { t } = useTranslation()
  const [content, setContent] = useState<{ image?: string; text?: string; error?: string } | null>(null)

  useEffect(() => {
    let image: string | undefined
    let cancelled = false
    setContent(null)
    api
      .get('/admin/files/preview', { params: { path }, responseType: 'blob' })
      .then(async ({ data }: { data: Blob }) => {
        const text = data.type.startsWith('image/') ? undefined : await data.text()
        if (cancelled) return
        if (text === undefined) image = URL.createObjectURL(data)
        setContent({ image, text })
      })
      .catch((err) => {
        if (cancelled) return
        const status = apiErrorStatus(err)
        setContent({ error: status === 415 ? 'fileBrowser.previewUnsupported' : status === 413 ? 'fileBrowser.previewTooLarge' : 'fileBrowser.previewLoadFailed' })
      })
    return () => {
      cancelled = true
      if (image) URL.revokeObjectURL(image)
    }
  }, [path])

  if (!content) return <div className="h-40 shrink-0 rounded-control bg-fill animate-pulse" />
  if (content.error) return <p className="text-sm text-danger-300">{t(content.error)}</p>
  if (content.image) {
    // eslint-disable-next-line @next/next/no-img-element -- blob URL
    return <img src={content.image} alt={name} className="max-h-80 w-full shrink-0 rounded-control bg-surface-2 object-contain" />
  }
  return (
    <pre className="max-h-80 shrink-0 overflow-auto whitespace-pre-wrap break-words rounded-control bg-surface-2 p-3 font-mono text-xs leading-relaxed text-ink-80">
      {['xml', 'nfo'].includes(fileExtension(name)) ? highlightXml(content.text ?? '') : content.text}
    </pre>
  )
}
