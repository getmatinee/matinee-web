// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Sidebar navigation, pinned or hovering on desktop and a drawer on mobile

'use client'

import { Suspense, useCallback, useEffect, useState, useRef, type ReactNode } from 'react'
import Link from 'next/link'
import Image from 'next/image'
import { usePathname, useSearchParams } from 'next/navigation'
import { FiBookOpen, FiChevronsLeft, FiChevronsRight, FiDownload, FiFilm, FiFileText, FiHome, FiLayers, FiMoreVertical, FiMusic, FiPlus, FiSettings, FiTv, FiX } from 'react-icons/fi'
import { api } from '@/lib/api'
import { libraryDetailPath } from '@/lib/mediaRoutes'
import { isNativeApp } from '@/lib/runtimeConfig'
import { useOffline } from '@/lib/offline/OfflineProvider'
import { useSidebarPin } from '@/lib/useSidebarPin'
import { useAuth } from '@/contexts/AuthContext'
import { useBrand } from '@/contexts/BrandContext'
import { useLogoSrc } from '@/lib/useLogoSrc'
import { useMusicPlayerOptional } from '@/contexts/MusicPlayerContext'
import { canManageContent } from '@/lib/contentAccess'
import { useScanRequest } from '@/lib/useLibraryJobs'
import { RetryAlert } from '@/components/ui/Alert'
import { IconButton } from '@/components/ui/Button'
import { MenuItem } from '@/components/ui/MenuItem'
import AnchoredMenu from '@/components/ui/AnchoredMenu'
import LibrarySettingsModal from '@/components/libraries/LibrarySettingsModal'
import { useTranslation } from '@/lib/i18n'

type Library = {
  id: string
  name: string
  library_type: string
} & Record<string, unknown>

const typeIcons: Record<string, ReactNode> = {
  movie: <FiFilm className="w-4 h-4" />,
  tv: <FiTv className="w-4 h-4" />,
  documentary: <FiFileText className="w-4 h-4" />,
  music: <FiMusic className="w-4 h-4" />,
  audiobooks: <FiBookOpen className="w-4 h-4" />,
  other: <FiLayers className="w-4 h-4" />,
}

interface NavigationProps {
  isMobile?: boolean
  onClose?: () => void
  onAddLibrary?: () => void
}

// useSearchParams must sit under a Suspense boundary for static export
export default function Navigation(props: NavigationProps) {
  return (
    <Suspense fallback={null}>
      <NavigationInner {...props} />
    </Suspense>
  )
}

function NavigationInner({ isMobile = false, onClose, onAddLibrary }: NavigationProps) {
  const [libraries, setLibraries] = useState<Library[]>([])
  const pathname = usePathname()
  const searchParams = useSearchParams()
  const { user, account } = useAuth()
  const { displayName } = useBrand()
  const markSrc = useLogoSrc('mark')
  const wordmarkSrc = useLogoSrc('wordmark')
  const { t } = useTranslation()
  const { isOffline } = useOffline()
  const requestScan = useScanRequest()
  const [loadFailed, setLoadFailed] = useState(false)
  const [menuLibraryId, setMenuLibraryId] = useState<string | null>(null)
  const [editLibrary, setEditLibrary] = useState<Library | null>(null)
  const menuButtonRef = useRef<HTMLButtonElement>(null)
  const musicPlayer = useMusicPlayerOptional()
  const playerOpen = Boolean(musicPlayer?.currentTrack)
  const fetchingRef = useRef(false)
  const [native, setNative] = useState(false)
  useEffect(() => setNative(isNativeApp()), [])

  const { asideRef, pinned, setPinned, expanded } = useSidebarPin(menuLibraryId !== null, !isMobile)
  const isCollapsed = !isMobile && !expanded
  const showLabels = !isCollapsed

  const loadLibraries = useCallback(async () => {
    if (fetchingRef.current) return
    fetchingRef.current = true
    try {
      const { data } = await api.get('/libraries')
      setLibraries(data || [])
      setLoadFailed(false)
    } catch {
      setLoadFailed(true)
    } finally {
      fetchingRef.current = false
    }
  }, [])

  useEffect(() => {
    void loadLibraries()
    window.addEventListener('libraryChanged', loadLibraries)
    return () => window.removeEventListener('libraryChanged', loadLibraries)
  }, [loadLibraries, isOffline])

  const baseClasses = isMobile
    ? 'w-72 h-full'
    : `${isCollapsed ? 'w-20' : 'w-72'} hidden lg:flex flex-col fixed inset-y-0 left-safe z-50 min-w-0 overflow-x-hidden transition-[width] duration-150 motion-reduce:transition-none`

  const handleAddLibrary = () => {
    onAddLibrary?.()
    onClose?.()
  }

  const closeLibraryMenu = useCallback(() => setMenuLibraryId(null), [])

  const toggleLibraryMenu = (library: Library) => {
    setMenuLibraryId((current) => (current === library.id ? null : library.id))
  }

  const triggerScan = (library: Library) => {
    setMenuLibraryId(null)
    void requestScan(library.id)
  }

  const canManage = !isOffline && canManageContent(user, account)
  const showLibraryMenu = canManage && showLabels
  const menuLibrary = menuLibraryId ? libraries.find((l) => l.id === menuLibraryId) : undefined

  return (
    <>
      {/* Holds the resting width in flow so a hover expansion overlays the page instead of reflowing it */}
      {!isMobile && <div aria-hidden className={`hidden lg:block shrink-0 ${pinned ? 'w-72' : 'w-20'}`} />}
      <aside
        ref={asideRef}
        style={!isMobile && playerOpen ? { bottom: 'var(--player-bar-height, 97px)' } : undefined}
        className={`bg-background-scrim-60 border-r border-line-subtle backdrop-blur-xl text-white ${baseClasses}`}
      >
        <div
          className={`flex items-center ${
            isCollapsed ? 'justify-center' : 'justify-between'
          } px-4 pt-safe h-app-header border-b border-line-subtle shrink-0 min-w-0`}
        >
          <Link
            href="/"
            onClick={isMobile ? onClose : undefined}
            className="min-w-0 flex items-center hover:opacity-80 transition-opacity"
          >
            <Image
              src={isCollapsed ? markSrc : wordmarkSrc}
              alt={displayName}
              width={isCollapsed ? 32 : 104}
              height={32}
              className={isCollapsed ? 'w-8 h-8 shrink-0 object-contain' : 'h-10 w-auto max-w-[160px] shrink-0 object-contain object-left'}
              unoptimized
            />
          </Link>
          {isMobile && (
            <IconButton variant="secondary" size="xl" onClick={onClose} aria-label={t('common.close')} className="shrink-0">
              <FiX />
            </IconButton>
          )}
          {!isMobile && !isCollapsed && (
            <IconButton
              variant="ghost"
              onClick={() => setPinned(!pinned)}
              className="shrink-0"
              aria-label={pinned ? t('nav.unpinNavigation') : t('nav.pinNavigation')}
            >
              {pinned ? <FiChevronsLeft /> : <FiChevronsRight />}
            </IconButton>
          )}
        </div>
  
        <nav className="flex flex-col flex-1 min-h-0 overflow-hidden p-3">
          <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden space-y-1">
            <NavLink
              href="/"
              collapsed={isCollapsed}
              icon={<FiHome className="w-4 h-4" />}
              onClick={isMobile ? onClose : undefined}
              className="mb-[13px]"
            >
              {t('nav.home')}
            </NavLink>
  
            <div className={`flex items-center gap-2 mb-1 mt-3 px-3 ${isCollapsed ? 'invisible' : ''}`}>
              <p className="group-label whitespace-nowrap">{t('nav.libraries')}</p>
              {canManage && (
                <AddLibraryButton onClick={handleAddLibrary} hint={t('nav.addLibraryHint')} />
              )}
            </div>
  
            <ul className="space-y-1">
              {libraries.map((library) => {
                const isActive = pathname === '/libraries/detail' && searchParams.get('id') === library.id
                const menuOpen = menuLibraryId === library.id
                return (
                  <li key={library.id} className="relative group/lib">
                    <Link
                      href={libraryDetailPath(library.id)}
                      onClick={isMobile ? onClose : undefined}
                      title={isCollapsed ? library.name : undefined}
                      aria-current={isActive ? 'page' : undefined}
                      className={`flex items-center gap-3 py-2 min-h-9.5 rounded-control text-sm transition-colors ${
                        isCollapsed ? 'justify-center px-2' : 'px-3'
                      } ${showLibraryMenu ? 'pr-9' : ''} ${
                        isActive
                          ? 'bg-primary-tint-20 text-white'
                          : 'text-ink-70 group-hover/lib:bg-fill'
                      }`}
                    >
                      {typeIcons[library.library_type] || typeIcons.other}
                      {showLabels && <span className="truncate">{library.name}</span>}
                    </Link>
                    {showLibraryMenu && (
                      <button
                        type="button"
                        ref={menuOpen ? menuButtonRef : undefined}
                        onClick={() => toggleLibraryMenu(library)}
                        aria-label={t('nav.libraryMenu', { name: library.name })}
                        className={`absolute right-1.5 top-1/2 transform-[translateY(-50%)] p-1.5 rounded-control text-ink-60 hover:text-white hover:bg-fill-2 transition ${
                          isActive || menuOpen
                            ? 'opacity-100'
                            : '[@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-hover/lib:opacity-100 [@media(hover:hover)]:focus-visible:opacity-100'
                        }`}
                      >
                        <FiMoreVertical className="w-4 h-4" />
                      </button>
                    )}
                  </li>
                )
              })}
              {libraries.length === 0 && loadFailed && (
                <li className={isCollapsed ? 'invisible' : ''}>
                  <RetryAlert retryLabel={t('common.retry')} onRetry={() => void loadLibraries()}>
                    {t('libraryActions.loadFailed')}
                  </RetryAlert>
                </li>
              )}
              {libraries.length === 0 && !loadFailed && (
                <li className={`caption px-3 py-2 whitespace-nowrap ${isCollapsed ? 'invisible' : ''}`}>{t('nav.noLibraries')}</li>
              )}
            </ul>
          </div>
  
          <div
            className={`shrink-0 border-t border-line-subtle pt-3 mt-2 space-y-1 ${playerOpen ? '' : 'pb-safe'}`}
            style={playerOpen && isMobile ? { paddingBottom: 'var(--player-bar-height, 97px)' } : undefined}
          >
            {native && (
              <NavLink
                href="/downloads"
                collapsed={isCollapsed}
                icon={<FiDownload className="w-4 h-4" />}
                onClick={isMobile ? onClose : undefined}
              >
                {t('common.downloads')}
              </NavLink>
            )}
            {!isOffline && (
              <NavLink
                href="/watchlist"
                collapsed={isCollapsed}
                icon={<FiLayers className="w-4 h-4" />}
                onClick={isMobile ? onClose : undefined}
              >
                {t('common.watchlists')}
              </NavLink>
            )}
            {!isOffline && libraries.some((library) => library.library_type === 'music') && (
              <NavLink
                href="/playlists"
                collapsed={isCollapsed}
                icon={<FiMusic className="w-4 h-4" />}
                onClick={isMobile ? onClose : undefined}
              >
                {t('common.playlists')}
              </NavLink>
            )}
            {canManage && (
              <NavLink
                href="/settings"
                collapsed={isCollapsed}
                icon={<FiSettings className="w-4 h-4" />}
                onClick={isMobile ? onClose : undefined}
              >
                {t('serverSettings.title')}
              </NavLink>
            )}
          </div>
        </nav>
        {menuLibrary && (
          <AnchoredMenu open onClose={closeLibraryMenu} anchorRef={menuButtonRef} width={160} align="side">
            <MenuItem
              onClick={() => {
                setMenuLibraryId(null)
                setEditLibrary(menuLibrary)
              }}
            >
              {t('common.edit')}
            </MenuItem>
            <MenuItem onClick={() => triggerScan(menuLibrary)}>{t('libraryActions.scan')}</MenuItem>
          </AnchoredMenu>
        )}
        <LibrarySettingsModal
          open={Boolean(editLibrary)}
          library={editLibrary}
          onClose={() => setEditLibrary(null)}
          onSaved={() => setEditLibrary(null)}
        />
      </aside>
    </>
  )
}

function AddLibraryButton({ onClick, hint }: { onClick: () => void; hint: string }) {
  return (
    <div className="relative group">
      <button
        type="button"
        onClick={onClick}
        className="p-1 rounded-control bg-fill hover:bg-fill-2 text-primary-300 transition"
        aria-label={hint}
      >
        <FiPlus className="w-3.5 h-3.5" />
      </button>
      <div className="theme-dark absolute left-0 top-full mt-2 z-50 w-48 text-xs text-ink-80 bg-scrim-90 px-3 py-2 rounded-control opacity-0 group-hover:opacity-100 pointer-events-none whitespace-normal">
        {hint}
      </div>
    </div>
  )
}

function NavLink({
  href,
  children,
  collapsed,
  icon,
  onClick,
  className = '',
}: {
  href: string
  children: React.ReactNode
  collapsed: boolean
  icon: React.ReactNode
  onClick?: () => void
  className?: string
}) {
  const pathname = usePathname()
  const isActive = pathname === href || (href !== '/' && pathname.startsWith(`${href}/`))
  return (
    <Link
      href={href}
      onClick={onClick}
      title={collapsed ? String(children) : undefined}
      aria-current={isActive ? 'page' : undefined}
      className={`flex items-center gap-3 py-2 min-h-9.5 rounded-control text-sm transition-colors ${
        collapsed ? 'justify-center px-2' : 'px-3'
      } ${isActive ? 'bg-primary-tint-20 text-white' : 'text-ink-70 hover:bg-fill'} ${className}`}
    >
      {icon}
      {!collapsed && <span className="truncate">{children}</span>}
    </Link>
  )
}
