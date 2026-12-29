// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Decides where a dragged entry lands while it passes the others, and whether the order is a new one at the end

export interface DragOrder {
  placeOver: (ids: readonly string[], overId: string | undefined) => number
  isNew: (ids: readonly string[]) => boolean
}

// Answers -1 where the entry stays. An entry it just passed counts again only once the pointer left it, since a taller one is still under the pointer then
export function startDrag(id: string, idsAtStart: readonly string[]): DragOrder {
  let passedId: string | null = null
  return {
    placeOver: (ids, overId) => {
      if (overId === id) passedId = null
      if (!overId || overId === id || overId === passedId) return -1
      const place = ids.indexOf(overId)
      if (place >= 0) passedId = overId
      return place
    },
    isNew: (ids) => ids.length !== idsAtStart.length || ids.some((other, index) => other !== idsAtStart[index]),
  }
}

const EDGE_PX = 72
const EDGE_STEP_PX = 7

// Pixels to scroll per frame while a finger holds an entry near the upper or lower edge of the list's scroll area
export function edgeScroll(y: number, top: number, bottom: number): number {
  if (y > bottom - EDGE_PX) return EDGE_STEP_PX
  if (y < top + EDGE_PX) return -EDGE_STEP_PX
  return 0
}
