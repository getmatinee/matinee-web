// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Names the open page in the browser tab, the history and the bookmarks

'use client'

import { useEffect } from 'react'
import { product, SITE_TITLE } from '@/lib/product'

let shown = SITE_TITLE
let observer: MutationObserver | null = null

function apply(): void {
  if (document.title !== shown) document.title = shown
}

// Next writes its static title again on some navigations, even after the page has set its own
function show(title: string): void {
  shown = title
  apply()
  if (observer) return
  observer = new MutationObserver(apply)
  observer.observe(document.head, { subtree: true, childList: true, characterData: true })
}

// Spaces collapse as they do in document.title, or the two would never compare equal
export function pageTitle(title: string | null | undefined): string {
  const name = title?.replace(/\s+/g, ' ').trim()
  return name ? `${name} | ${product.name}` : SITE_TITLE
}

// An empty title is a page that is still loading or has no name of its own
export function usePageTitle(title: string | null | undefined): void {
  useEffect(() => {
    show(pageTitle(title))
    return () => show(SITE_TITLE)
  }, [title])
}
