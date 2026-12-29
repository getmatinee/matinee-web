// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Loads the public branding config, exposes it app-wide and points the browser tab icon at the uploaded logo
'use client'

import { createContext, useContext, useEffect, useMemo, useState, ReactNode } from 'react'
import axios from 'axios'
import { apiUrl, getApiBaseUrl } from '@/lib/api'
import { getServerBaseUrl, isNativeApp } from '@/lib/runtimeConfig'
import { product } from '@/lib/product'

export interface BrandConfig {
  displayName: string
  brandName: string
  logoUrl: string | null
  iconUrl: string | null
  publicWebUrl: string
  publicApiUrl: string
}

const defaultBrand: BrandConfig = {
  displayName: product.name,
  brandName: '',
  logoUrl: null,
  iconUrl: null,
  publicWebUrl: '',
  publicApiUrl: '',
}

const BrandContext = createContext<BrandConfig>(defaultBrand)
const BrandRefreshContext = createContext<(() => Promise<void>) | null>(null)

function parsePublicConfig(data: Record<string, unknown>): BrandConfig {
  const logoPath = data.brand_logo_url as string | undefined
  const iconPath = data.brand_icon_url as string | undefined
  return {
    displayName: (data.display_name as string) || product.name,
    brandName: (data.brand_name as string) || '',
    logoUrl: logoPath ? `${getApiBaseUrl()}${logoPath}` : null,
    iconUrl: iconPath ? `${getApiBaseUrl()}${iconPath}` : null,
    publicWebUrl: (data.public_web_url as string) || '',
    publicApiUrl: (data.public_api_url as string) || '',
  }
}

export function BrandProvider({ children }: { children: ReactNode }) {
  const [brand, setBrand] = useState<BrandConfig>(defaultBrand)
  const refresh = async () => {
    try {
      const next = await refreshBrandConfig()
      setBrand(next)
    } catch {
      setBrand(defaultBrand)
    }
  }

  useEffect(() => {
    refresh()
  }, [])

  useEffect(() => applyBrandIcon(brand.iconUrl), [brand.iconUrl])

  const value = useMemo(() => brand, [brand])
  return (
    <BrandRefreshContext.Provider value={refresh}>
      <BrandContext.Provider value={value}>{children}</BrandContext.Provider>
    </BrandRefreshContext.Provider>
  )
}

export function useRefreshBrand() {
  const refresh = useContext(BrandRefreshContext)
  return refresh ?? (async () => {})
}

export function useBrand() {
  return useContext(BrandContext)
}

// Brand icon replaces the shipped product icon in the tab and on the home screen, and the original hrefs come back without one
function applyBrandIcon(iconUrl: string | null): () => void {
  if (typeof document === 'undefined' || !iconUrl) return () => {}
  const links = Array.from(
    document.querySelectorAll<HTMLLinkElement>('link[rel="icon"], link[rel="apple-touch-icon"]'),
  )
  const previous = links.map((link) => ({ link, href: link.getAttribute('href'), type: link.getAttribute('type') }))
  for (const link of links) {
    link.href = iconUrl
    link.removeAttribute('sizes')
    link.type = iconUrl.endsWith('.svg') ? 'image/svg+xml' : 'image/png'
  }
  return () => {
    for (const { link, href, type } of previous) {
      if (href) link.setAttribute('href', href)
      if (type) link.setAttribute('type', type)
      else link.removeAttribute('type')
    }
  }
}

async function refreshBrandConfig(): Promise<BrandConfig> {
  if (isNativeApp() && !getServerBaseUrl()) return defaultBrand
  const { data } = await axios.get(apiUrl('/public/config'))
  return parsePublicConfig(data)
}
