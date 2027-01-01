// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Picks how a player can fill the screen, since Safari on the iPhone allows it for a video element only

import type { WebkitVideo } from '@/lib/pictureInPicture'

export type FullscreenMode = 'element' | 'video'

export function fullscreenMode(
  elementEnabled: boolean,
  probe: Pick<WebkitVideo, 'webkitEnterFullscreen'> | null,
): FullscreenMode | null {
  if (elementEnabled) return 'element'
  return typeof probe?.webkitEnterFullscreen === 'function' ? 'video' : null
}
