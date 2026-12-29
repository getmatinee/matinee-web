// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Browser download of one file under the media root, through a link the server signs for that file alone

import { api, getApiUrl } from '@/lib/api'

// Resolves false when the server refuses the link. The transfer itself belongs to the browser from there on
export async function downloadRootFile(path: string): Promise<boolean> {
  try {
    const { data } = await api.post('/admin/files/download-link', { path })
    const anchor = document.createElement('a')
    anchor.href = `${getApiUrl()}/files/download?token=${encodeURIComponent(data.token)}`
    anchor.download = ''
    document.body.appendChild(anchor)
    anchor.click()
    anchor.remove()
    return true
  } catch {
    return false
  }
}
