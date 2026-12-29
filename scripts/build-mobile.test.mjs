// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Mobile build staging preserves standalone files and the last usable export when compilation fails

import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import { mkdir, mkdtemp, readFile, readdir, realpath, rm, writeFile } from 'node:fs/promises'
import { syncBuiltinESMExports } from 'node:module'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { buildMobile } from './build-mobile.mjs'

async function populateProject(root) {
  for (const dir of ['app', 'node_modules', '.next/standalone', 'out-build']) await mkdir(path.join(root, dir), { recursive: true })
  await writeFile(path.join(root, 'app/page.tsx'), 'export default function Page() { return null }')
  await writeFile(path.join(root, 'next.config.js'), 'module.exports = { output: "export", distDir: "out-build" }')
  await writeFile(path.join(root, '.next/standalone/server.js'), 'standalone release')
  await writeFile(path.join(root, 'out-build/index.html'), 'previous mobile release')
}

async function fixture(t) {
  const parent = await mkdtemp(path.join(os.tmpdir(), 'matinee-mobile-staging-test-'))
  const root = path.join(parent, 'web')
  await populateProject(root)
  t.after(() => rm(parent, { recursive: true, force: true }))
  return { root, parent }
}

test('a mobile compiler that replaces .next cannot erase the standalone release', async (t) => {
  const { root, parent } = await fixture(t)
  await buildMobile(root, async (workspace) => {
    assert.equal(await realpath(path.join(workspace, 'node_modules')), await realpath(path.join(root, 'node_modules')))
    assert.equal(await readFile(path.join(workspace, 'app/page.tsx'), 'utf8'), await readFile(path.join(root, 'app/page.tsx'), 'utf8'))
    await rm(path.join(workspace, '.next'), { recursive: true, force: true })
    await mkdir(path.join(workspace, '.next'))
    await writeFile(path.join(workspace, '.next/BUILD_ID'), 'mobile build')
    assert.equal(await readFile(path.join(root, '.next/standalone/server.js'), 'utf8'), 'standalone release')
    await rm(path.join(workspace, 'out-build'), { recursive: true, force: true })
    await mkdir(path.join(workspace, 'out-build'))
    await writeFile(path.join(workspace, 'out-build/index.html'), 'new mobile release')
    assert.equal(await readFile(path.join(root, 'out-build/index.html'), 'utf8'), 'previous mobile release')
  })
  assert.equal(await readFile(path.join(root, '.next/standalone/server.js'), 'utf8'), 'standalone release')
  assert.equal(await readFile(path.join(root, 'out-build/index.html'), 'utf8'), 'new mobile release')
  assert.deepEqual(await readdir(parent), ['web'])
  assert.equal((await readdir(root)).some((entry) => entry.startsWith('.matinee-mobile-build-')), false)
})

test('a failed mobile build preserves the previous export and removes its temporary workspace', async (t) => {
  const { root, parent } = await fixture(t)
  await assert.rejects(buildMobile(root, async (workspace) => {
    await mkdir(path.join(workspace, 'out-build'))
    await writeFile(path.join(workspace, 'out-build/index.html'), 'incomplete export')
    throw new Error('Compilation failed')
  }), { message: 'Compilation failed' })
  assert.equal(await readFile(path.join(root, 'out-build/index.html'), 'utf8'), 'previous mobile release')
  assert.equal(await readFile(path.join(root, '.next/standalone/server.js'), 'utf8'), 'standalone release')
  assert.deepEqual(await readdir(parent), ['web'])
  assert.equal((await readdir(root)).some((entry) => entry.startsWith('.matinee-mobile-build-')), false)
})

test('a compiler without an export cannot replace the last usable mobile bundle', async (t) => {
  const { root, parent } = await fixture(t)
  await assert.rejects(buildMobile(root, async () => {}), { code: 'ENOENT' })
  assert.equal(await readFile(path.join(root, 'out-build/index.html'), 'utf8'), 'previous mobile release')
  assert.deepEqual(await readdir(parent), ['web'])
  assert.equal((await readdir(root)).some((entry) => entry.startsWith('.matinee-mobile-build-')), false)
})

test('a publication failure restores the previous mobile bundle', async (t) => {
  const { root } = await fixture(t)
  const rename = fs.rename
  t.mock.method(fs, 'rename', async (source, destination) => {
    if (path.basename(source) === 'out-build' && destination === path.join(root, 'out-build')) {
      throw Object.assign(new Error('Publication refused'), { code: 'EACCES' })
    }
    return rename(source, destination)
  })
  syncBuiltinESMExports()
  try {
    await assert.rejects(buildMobile(root, async (workspace) => {
      await mkdir(path.join(workspace, 'out-build'))
      await writeFile(path.join(workspace, 'out-build/index.html'), 'new mobile release')
    }), { code: 'EACCES' })
    assert.equal(await readFile(path.join(root, 'out-build/index.html'), 'utf8'), 'previous mobile release')
    assert.equal(await readFile(path.join(root, '.next/standalone/server.js'), 'utf8'), 'standalone release')
    assert.equal((await readdir(root)).some((entry) => entry.startsWith('.matinee-mobile-build-')), false)
  } finally {
    t.mock.restoreAll()
    syncBuiltinESMExports()
  }
})
