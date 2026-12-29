// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Login credentials stay with their server and cannot revive a superseded session

import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { registerHooks } from 'node:module'
import ts from 'typescript'
import axios from 'axios'
import { api } from '@/lib/api'

test('late native login credentials are revoked after logout or another login', async () => {
  const values = new Map<string, string>([['serverBaseUrl', 'https://first.test']])
  const revoked: Array<{ url: string; body: any }> = []
  const originalPost = api.post
  const originalGet = api.get
  const originalRevoke = axios.post
  Object.assign(globalThis, {
    localStorage: {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => { values.set(key, value) },
      removeItem: (key: string) => { values.delete(key) },
    },
    window: { Capacitor: { isNativePlatform: () => true } },
  })
  const hooks = registerHooks({
    resolve(specifier, context, next) {
      if (context.parentURL?.endsWith('/AuthContext.tsx')) {
        if (specifier === 'react') return {
          url: 'data:text/javascript,export const createContext=()=>({Provider:{}}),useState=x=>[x,()=>{}],useEffect=()=>{},useMemo=f=>f(),useCallback=f=>f,useRef=x=>({current:x}),useContext=()=>{}', shortCircuit: true,
        }
        if (specifier === 'react/jsx-runtime') return { url: 'data:text/javascript,export const jsx=(_,props)=>props.value', shortCircuit: true }
        if (specifier === '@/lib/deviceIdentity') return { url: 'data:text/javascript,export const currentDeviceIdentity=async()=>({name:"Phone",form_factor:"phone",platform:"iOS",model:"",os_version:"",app_version:""}),registerDeviceIdentity=async()=>{}', shortCircuit: true }
      }
      return next(specifier, context)
    },
    load(url, context, next) {
      if (!url.endsWith('/AuthContext.tsx')) return next(url, context)
      return { format: 'module', source: ts.transpileModule(readFileSync(new URL(url), 'utf8'), {
        compilerOptions: { module: ts.ModuleKind.ESNext, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022 },
      }).outputText, shortCircuit: true }
    },
  })
  try {
    const { AuthProvider } = await import('@/contexts/AuthContext')
    const auth = AuthProvider({ children: null }) as any
    axios.post = (async (url, body) => { revoked.push({ url, body }); return { data: {} } }) as typeof axios.post
    api.get = (async () => ({ data: {} })) as typeof api.get
    let finishDevice!: (value: any) => void
    let waitForDevice!: () => void
    const deviceRequested = new Promise<void>((resolve) => { waitForDevice = resolve })
    api.post = (async (url) => {
      if (url === '/auth/login') return { data: { token: 'jwt_old', refresh_token: 'mrt_old', user: { id: 'old' } } }
      waitForDevice()
      return new Promise((resolve) => { finishDevice = resolve })
    }) as typeof api.post
    const first = auth.login('old', 'password')
    const rejected = assert.rejects(first, { code: 'ERR_SESSION_CHANGED' })
    await deviceRequested
    auth.logout()
    values.set('serverBaseUrl', 'https://second.test')
    api.post = (async (url) => ({ data: url === '/auth/login'
      ? { token: 'jwt_new', refresh_token: 'mrt_new', user: { id: 'new' } }
      : { token: 'mtk_new' } })) as typeof api.post
    await auth.login('new', 'password')
    finishDevice({ data: { token: 'mtk_old' } })
    await rejected
    assert.equal(values.get('token'), 'mtk_new')
    assert.equal(JSON.parse(values.get('user')!).id, 'new')
    assert.equal(values.has('refresh_token'), false)
    assert.ok(revoked.some(({ url, body }) => url === 'https://first.test/api/auth/logout'
      && body.refresh_token === 'mrt_old' && body.device_token === 'mtk_old'))
  } finally {
    api.post = originalPost
    api.get = originalGet
    axios.post = originalRevoke
    hooks.deregister()
    delete (globalThis as any).localStorage
    delete (globalThis as any).window
  }
})
