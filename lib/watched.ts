// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Marks a media item, season, episode or single file watched or unwatched for the calling user

import { api } from '@/lib/api'

export async function setWatched(
  mediaId: string,
  watched: boolean,
  opts?: { seasonNumber?: number; episodeId?: string; mediaFileId?: string },
): Promise<void> {
  await api.post('/playback/watched', {
    media_id: mediaId,
    watched,
    season_number: opts?.seasonNumber,
    episode_id: opts?.episodeId,
    media_file_id: opts?.mediaFileId,
  })
}
