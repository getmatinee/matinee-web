// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Mobile exports build in a separate workspace because Next uses .next even with a custom export destination

import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { cp, mkdtemp, readdir, rename, rm, stat, symlink, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const skipped = new Set(['node_modules', '.git', '.next', 'out', 'out-build', 'dist', 'build', '.fontconfig-cache'])
const workspacePrefix = '.matinee-mobile-build-'

function runNext(workspace, root) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [path.join(root, 'node_modules/next/dist/bin/next'), 'build'], {
      cwd: workspace,
      env: { ...process.env, BUILD_TARGET: 'mobile' },
      stdio: 'inherit',
    })
    const interrupt = () => child.kill('SIGINT')
    const terminate = () => child.kill('SIGTERM')
    process.once('SIGINT', interrupt)
    process.once('SIGTERM', terminate)
    const cleanup = () => {
      process.removeListener('SIGINT', interrupt)
      process.removeListener('SIGTERM', terminate)
    }
    child.once('error', (error) => { cleanup(); reject(error) })
    child.once('exit', (code, signal) => {
      cleanup()
      if (code === 0) resolve()
      else reject(new Error(`Mobile export ended with ${signal || `exit code ${code}`}`))
    })
  })
}

export async function buildMobile(root, build = runNext) {
  root = path.resolve(root)
  const workspace = await mkdtemp(path.join(root, workspacePrefix))
  try {
    for (const entry of await readdir(root)) {
      if (skipped.has(entry) || entry.startsWith(workspacePrefix) || entry.endsWith('.tsbuildinfo') || entry.endsWith('.log')) continue
      await cp(path.join(root, entry), path.join(workspace, entry), { recursive: true })
    }
    await symlink(path.join(root, 'node_modules'), path.join(workspace, 'node_modules'))
    const config = `const config = require(${JSON.stringify(path.join(root, 'next.config.js'))})\nmodule.exports = { ...config, outputFileTracingRoot: ${JSON.stringify(root)} }\n`
    await writeFile(path.join(workspace, 'next.config.js'), config)
    await build(workspace, root)
    const exported = path.join(workspace, 'out-build')
    if (!(await stat(path.join(exported, 'index.html'))).isFile()) throw new Error('Mobile export is missing index.html')
    const destination = path.join(root, 'out-build')
    const previous = path.join(workspace, 'previous-export')
    const hadPrevious = existsSync(destination)
    if (hadPrevious) await rename(destination, previous)
    try {
      await rename(exported, destination)
    } catch (error) {
      if (hadPrevious) await rename(previous, destination)
      throw error
    }
  } finally {
    await rm(workspace, { recursive: true, force: true })
  }
}

if (process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url) {
  const root = fileURLToPath(new URL('..', import.meta.url))
  buildMobile(root).catch((error) => {
    console.error(error.message)
    process.exitCode = 1
  })
}
