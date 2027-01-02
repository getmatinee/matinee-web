// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Lets the user create and manage custom media lists and their items

'use client'

import { Suspense, useCallback, useEffect, useState } from 'react'
import { FiArrowLeft, FiGlobe, FiHeart, FiList, FiPlus, FiUsers, FiX } from 'react-icons/fi'
import MediaGrid from '@/components/MediaGrid'
import AddMediaSearchModal from '@/components/media/AddMediaSearchModal'
import SortSelect from '@/components/libraries/SortSelect'
import { COLLECTION_SORT_OPTIONS, useLibrarySort } from '@/lib/librarySort'
import { CollectionEditBar, CollectionHeader, CollectionOverview, useCollectionListing, useCollectionRoute } from '@/components/media/CollectionPage'
import CoverMosaic from '@/components/media/CoverMosaic'
import { ListCard } from '@/components/media/ListCard'
import PosterFrame from '@/components/media/PosterFrame'
import ShareCollectionDialog from '@/components/media/ShareCollectionDialog'
import { api } from '@/lib/api'
import { useTranslation } from '@/lib/i18n'
import { useToast } from '@/lib/useToast'
import { useMinBusySet } from '@/lib/useMinBusy'
import { moveItem } from '@/lib/reorder'
import { useDragReorder } from '@/lib/useDragReorder'
import { RetryAlert } from '@/components/ui/Alert'
import { Button, IconButton } from '@/components/ui/Button'
import { MoveButtons } from '@/components/ui/MoveButtons'
import { MoreMenu } from '@/components/ui/MoreMenu'
import { Badge } from '@/components/ui/Badge'
import { EmptyState } from '@/components/ui/EmptyState'
import { Spinner } from '@/components/ui/Spinner'
import { countText } from '@/lib/countText'

interface UserList {
  id: string
  name: string
  description?: string | null
  is_favorites: boolean
  is_public: boolean
  owner: boolean
  item_count: number
  created_at?: string
  cover_urls?: string[]
}

const isPinnedList = (l: UserList) => l.is_favorites

function WatchlistPageInner() {
  const toast = useToast()
  const { t } = useTranslation()
  const route = useCollectionRoute()
  const [sort, setSort] = useLibrarySort('watchlist', 'title_asc')
  const [items, setItems] = useState<any[]>([])
  const [itemsFailed, setItemsFailed] = useState(false)
  const [reloadKey, setReloadKey] = useState(0)
  const [editing, setEditing] = useState(false)
  const [addOpen, setAddOpen] = useState(false)
  const removeBusy = useMinBusySet()
  const {
    entries: lists,
    setEntries: setLists,
    loading,
    loadError,
    dirtyRef,
    selected,
    sortedEntries: sortedLists,
    createEntry: createList,
    renameEntry,
    deleteEntry: deleteList,
    togglePublic,
    shareOpen,
    setShareOpen,
  } = useCollectionListing<UserList>({
    endpoint: '/lists',
    listKey: 'lists',
    loadErrorMessage: t('watchlist.loadFailed'),
    missingMessage: t('watchlist.notFound'),
    saveErrorMessage: t('common.changeSaveFailed'),
    isPinned: isPinnedList,
    sort,
    route,
  })

  useEffect(() => {
    const id = route.selectedId
    if (!id) return
    setEditing(false)
    setItems([])
    setItemsFailed(false)
    let cancelled = false
    const loadDetail = async () => {
      try {
        const { data } = await api.get(`/lists/${id}`)
        if (!cancelled) setItems(data.items || [])
      } catch {
        if (!cancelled) setItemsFailed(true)
      }
    }
    void loadDetail()
    return () => {
      cancelled = true
    }
  }, [route.selectedId, reloadKey])

  const refreshSelected = useCallback(async () => {
    if (!selected) return
    try {
      const { data } = await api.get(`/lists/${selected.id}`)
      const loaded = data.items || []
      setItems(loaded)
      setLists((prev) =>
        prev.map((l) => (l.id === selected.id ? { ...l, item_count: loaded.length } : l)),
      )
      dirtyRef.current = true
    } catch {}
  }, [selected, setLists, dirtyRef])

  const removeItem = (mediaId: string) => {
    if (!selected) return
    void removeBusy.run(mediaId, async () => {
      try {
        await api.delete(`/lists/${selected.id}/items/${mediaId}`)
        setItems((prev) => prev.filter((i) => i.id !== mediaId))
        setLists((prev) =>
          prev.map((l) => (l.id === selected.id ? { ...l, item_count: Math.max(0, l.item_count - 1) } : l)),
        )
        dirtyRef.current = true
      } catch {
        toast.errorMessage(t('common.changeSaveFailed'))
      }
    })
  }

  const saveOrder = (next: any[]) => {
    if (!selected) return
    void (async () => {
      try {
        await api.put(`/lists/${selected.id}/order`, { media_ids: next.map((item) => item.id) })
        dirtyRef.current = true
      } catch {
        toast.errorMessage(t('common.changeSaveFailed'))
        void refreshSelected()
      }
    })()
  }

  const moveBy = (index: number, step: -1 | 1) => {
    const next = moveItem(items, index, index + step)
    setItems(next)
    saveOrder(next)
  }

  const drag = useDragReorder(items, (item) => item.id, setItems, saveOrder)

  if (route.selectedId) {
    if (!selected) {
      return loadError ?? <EmptyState icon={<Spinner size="md" />}>{t('common.loading')}</EmptyState>
    }
    const canManage = selected.owner && !selected.is_favorites
    const showEdit = selected.owner && (canManage || items.length > 0)
    return (
      <div className="space-y-8 pb-24">
        <Button variant="ghost" size="sm" onClick={route.close}>
          <FiArrowLeft /> {t('common.back')}
        </Button>

        <CollectionHeader
          cover={
            <CoverMosaic
              coverUrls={items.map((item) => item.poster_url)}
              alt={selected.name}
              aspect="poster"
              icon={
                selected.is_favorites ? (
                  <FiHeart className="w-10 h-10 text-primary-300" />
                ) : (
                  <FiList className="w-10 h-10 text-primary-300" />
                )
              }
              className="w-32 sm:w-40 shrink-0"
            />
          }
          title={selected.name}
          description={selected.description}
          facts={
            <>
              <span>{countText(t, 'items', itemsFailed ? selected.item_count : items.length)}</span>
              {!selected.owner && <span>{t('share.sharedTag')}</span>}
              {selected.is_public && <span>{t('share.publicTag')}</span>}
            </>
          }
          actions={
            <>
              {selected.owner && (
                <Button variant="primary" size="xl" className="mr-2" onClick={() => setAddOpen(true)}>
                  <FiPlus />
                  {t('watchlist.addMedia')}
                </Button>
              )}
              {showEdit && (
                <span className="hidden sm:contents">
                  <Button variant="ghost" size="xl" aria-pressed={editing} onClick={() => setEditing((prev) => !prev)}>
                    {editing ? t('common.done') : t('common.edit')}
                  </Button>
                </span>
              )}
              {(canManage || showEdit) && (
                <MoreMenu
                  size="xl"
                  narrowActions={
                    showEdit
                      ? [{ label: editing ? t('common.done') : t('common.edit'), onSelect: () => setEditing((prev) => !prev) }]
                      : []
                  }
                  actions={canManage ? [
                    { label: t('share.share'), onSelect: () => setShareOpen(true) },
                    {
                      label: selected.is_public ? t('share.makePrivate') : t('share.makePublic'),
                      onSelect: () => togglePublic(selected),
                    },
                  ] : []}
                />
              )}
            </>
          }
        />

        {editing && canManage && (
          <CollectionEditBar
            name={selected.name}
            placeholder={t('watchlist.renamePlaceholder')}
            deleteLabel={t('watchlist.deleteList')}
            deleteQuestion={t('watchlist.deleteConfirm', { name: selected.name })}
            onRename={(name) => renameEntry(selected, name)}
            onDelete={() => deleteList(selected)}
          />
        )}

        {itemsFailed ? (
          <RetryAlert retryLabel={t('common.retry')} onRetry={() => setReloadKey((key) => key + 1)}>
            {t('watchlist.itemsLoadFailed')}
          </RetryAlert>
        ) : items.length === 0 ? (
          <EmptyState icon={<FiList className="w-10 h-10" />}>{t('watchlist.emptyList')}</EmptyState>
        ) : editing && selected.owner ? (
          <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-6 xl:grid-cols-8 gap-3">
            {items.map((item, index) => (
              <div
                key={item.id}
                {...drag.rowProps(item.id)}
                title={t('common.dragToReorder')}
                className={`relative cursor-grab transition-opacity active:cursor-grabbing ${drag.draggingId === item.id ? 'opacity-50' : ''}`}
              >
                <PosterFrame
                  src={item.poster_url}
                  alt={item.title}
                  updatedAt={item.updated_at}
                  scrim={false}
                  sizes="200px"
                />
                <IconButton
                  variant="danger-solid"
                  shape="circle"
                  size="sm"
                  onClick={() => removeItem(item.id)}
                  loading={removeBusy.isBusy(item.id)}
                  aria-label={t('common.remove')}
                  className="absolute -top-2 -right-2 shadow-lg"
                >
                  <FiX className="w-4 h-4" />
                </IconButton>
                <div className="mt-1.5 flex items-center gap-0.5">
                  <p className="caption min-w-0 flex-1 truncate">{item.title}</p>
                  <MoveButtons canMoveUp={index > 0} canMoveDown={index < items.length - 1} onMove={(step) => moveBy(index, step)} />
                </div>
              </div>
            ))}
          </div>
        ) : (
          <MediaGrid media={items} aspectRatio={items.length > 0 && items.every((item) => item.square_poster) ? 'square' : 'poster'} />
        )}

        <ShareCollectionDialog
          open={shareOpen}
          onClose={() => setShareOpen(false)}
          basePath="/lists"
          targetId={selected.id}
        />

        <AddMediaSearchModal
          open={addOpen}
          onClose={() => setAddOpen(false)}
          mode="list"
          targetId={selected.id}
          targetName={selected.name}
          existingMediaIds={items.map((i) => i.id)}
          onAdded={refreshSelected}
        />
      </div>
    )
  }

  return (
    <CollectionOverview
      title={t('common.watchlists')}
      countLabel={!loading && lists.length > 0 ? String(lists.length) : undefined}
      loading={loading}
      loadError={loadError}
      isEmpty={lists.length === 0}
      emptyIcon={<FiList className="w-10 h-10" />}
      emptyLabel={t('watchlist.empty')}
      createLabel={t('watchlist.new')}
      createActionLabel={t('common.create')}
      createPlaceholder={t('watchlist.newPlaceholder')}
      onCreate={createList}
      sortControl={<SortSelect value={sort ?? 'title_asc'} onChange={setSort} options={COLLECTION_SORT_OPTIONS} />}
      scrollKey="watchlist"
    >
      {sortedLists.map((list) => (
        <ListCard
          key={list.id}
          cover={
            <CoverMosaic
              coverUrls={list.cover_urls}
              alt={list.name}
              aspect="poster"
              icon={
                list.is_favorites ? (
                  <FiHeart className="w-8 h-8 text-primary-300" />
                ) : (
                  <FiList className="w-8 h-8 text-primary-300" />
                )
              }
            />
          }
          name={list.name}
          meta={
            <>
              {countText(t, 'items', list.item_count)}
              {!list.owner && (
                <Badge>
                  <FiUsers className="w-3 h-3" /> {t('share.sharedTag')}
                </Badge>
              )}
              {list.is_public && (
                <Badge>
                  <FiGlobe className="w-3 h-3" /> {t('share.publicTag')}
                </Badge>
              )}
            </>
          }
          onOpen={() => route.open(list.id)}
        />
      ))}
    </CollectionOverview>
  )
}

export default function WatchlistPage() {
  return (
    <Suspense>
      <WatchlistPageInner />
    </Suspense>
  )
}
