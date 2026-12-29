// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Recompresses the bundled backgrounds in place to a few hundred KB, as JPEG only since WebP decode janks scrolling in the iOS shell
import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'
import sharp from 'sharp'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const SUBDIRS = ['login', 'ambiance']
const MAX_WIDTH = 1920
const QUALITY = 80
const SKIP_BELOW_BYTES = 700 * 1024

async function optimize(file) {
  const before = fs.statSync(file).size
  if (before < SKIP_BELOW_BYTES) return { file, skipped: true, before }

  const input = await fs.promises.readFile(file)
  const output = await sharp(input)
    .resize({ width: MAX_WIDTH, withoutEnlargement: true })
    .jpeg({ quality: QUALITY, progressive: true, mozjpeg: true })
    .toBuffer()

  await fs.promises.writeFile(file, output)
  return { file, skipped: false, before, after: output.length }
}

const kb = (n) => `${Math.round(n / 1024)} KB`

for (const subdir of SUBDIRS) {
  const dir = path.join(root, 'public', 'assets', 'img', subdir)
  if (!fs.existsSync(dir)) continue
  const files = fs
    .readdirSync(dir)
    .filter((name) => /\.jpe?g$/i.test(name))
    .map((name) => path.join(dir, name))

  for (const file of files) {
    const res = await optimize(file)
    const name = path.relative(root, file)
    if (res.skipped) {
      console.log(`skip ${name} (${kb(res.before)})`)
    } else {
      console.log(`opt  ${name}: ${kb(res.before)} -> ${kb(res.after)}`)
    }
  }
}
