// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Writes lib/backgrounds.generated.json at prebuild, since the statically exported mobile bundle has no server route for it
import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const IMAGE_EXT = /\.(jpe?g|webp|png)$/i

function list(subdir) {
  const dir = path.join(root, 'public', 'assets', 'img', subdir)
  if (!fs.existsSync(dir)) return []
  return fs
    .readdirSync(dir)
    .filter((name) => IMAGE_EXT.test(name))
    .sort()
    .map((name) => `/assets/img/${subdir}/${name}`)
}

const manifest = { login: list('login'), ambiance: list('ambiance') }
fs.writeFileSync(path.join(root, 'lib', 'backgrounds.generated.json'), JSON.stringify(manifest))
console.log(
  `backgrounds.generated.json: ${manifest.login.length} login, ${manifest.ambiance.length} ambiance image(s)`
)
