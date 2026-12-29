// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Runs the inline script of public/unsupported.html, the page for a browser engine too old for the interface, against a minimal DOM

import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const html = readFileSync(join(process.cwd(), 'public/unsupported.html'), 'utf8')
const script = /<script>([\s\S]*?)<\/script>/.exec(html)?.[1] ?? ''
// The page's fallback must equal the floor the boot guard enforces, so the test reads that constant
const bootGuard = readFileSync(join(process.cwd(), 'app/bootGuard.ts'), 'utf8')
const REQUIRED_CHROME = /REQUIRED_CHROME = (\d+)/.exec(bootGuard)?.[1] ?? ''

interface Rendered {
  found: string
  button: string
  href: string
  details: string
}

function render(search: string, userAgent: string): Rendered {
  const elements: Record<string, { text: string; children: any[]; appendChild(node: any): void }> = {}
  const created: any[] = []
  const document = {
    getElementById(id: string) {
      if (!elements[id]) {
        elements[id] = {
          text: '',
          children: [],
          appendChild(node: any) {
            this.text += node.text ?? ''
            this.children.push(node)
          },
        }
      }
      return elements[id]
    },
    createElement(tag: string) {
      const node = {
        tag,
        text: '',
        attrs: {} as Record<string, string>,
        setAttribute(key: string, value: string) {
          this.attrs[key] = value
        },
        appendChild(child: any) {
          this.text += child.text ?? ''
        },
      }
      created.push(node)
      return node
    },
    createTextNode: (text: string) => ({ text }),
  }
  new Function('location', 'navigator', 'document', script)({ search }, { userAgent }, document)
  const link = created.find((node) => node.tag === 'a')
  return {
    found: elements.found?.text ?? '',
    button: link?.text ?? '',
    href: link?.attrs.href ?? '',
    details: elements.ua?.text ?? '',
  }
}

const WEBVIEW_UA =
  'Mozilla/5.0 (Linux; Android 10; SM-G960F; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/91.0.4472.120 Mobile Safari/537.36'

test('the page is plain ES5, because the engine reading it is the old one', () => {
  assert.ok(script.length > 0, 'no inline script found in unsupported.html')
  for (const forbidden of [/=>/, /`/, /\blet\b/, /\bconst\b/, /\?\./, /\?\?/, /\bclass\b/]) {
    assert.ok(!forbidden.test(script), `unsupported.html uses ${forbidden}, which an old engine cannot parse`)
  }
})

// Names the app that actually supplies the engine, since a package we picked can be a disabled app that cannot be updated
test('it names the provider it was given and links to that package', () => {
  const page = render(
    '?pkg=com.android.chrome&label=Google+Chrome&ver=91.0.4472.120&req=111',
    WEBVIEW_UA,
  )
  assert.match(page.found, /Google Chrome 91\.0\.4472\.120/)
  assert.match(page.found, /needs 111 or newer/)
  assert.equal(page.button, 'Update Google Chrome')
  assert.equal(page.href, 'https://play.google.com/store/apps/details?id=com.android.chrome')
})

test('a label carrying spaces and accents survives the query', () => {
  const page = render('?pkg=com.example.wv&label=Browser+f%C3%BCr+Sie&ver=12.1&req=111', WEBVIEW_UA)
  assert.match(page.found, /Browser für Sie 12\.1/)
  assert.equal(page.button, 'Update Browser für Sie')
})

test('with nothing handed over it falls back to the user agent', () => {
  const page = render('', WEBVIEW_UA)
  assert.match(page.found, /reports version 91/)
  assert.equal(page.href, 'https://play.google.com/store/apps/details?id=com.google.android.webview')
})

test('an unrecognisable user agent still states the requirement', () => {
  const page = render('', 'something that names no engine at all')
  assert.ok(REQUIRED_CHROME, 'the boot guard constant was not found')
  assert.match(page.found, new RegExp(`needs ${REQUIRED_CHROME} or newer`))
})

// Photograph of this screen has to be enough to diagnose a device
test('the details block carries the package and the full user agent', () => {
  const page = render('?pkg=com.android.chrome&ver=91.0.4472.120&req=111', WEBVIEW_UA)
  assert.match(page.details, /com\.android\.chrome 91\.0\.4472\.120/)
  assert.ok(page.details.includes(WEBVIEW_UA), 'the user agent is missing from the details')
})

test('the required version comes from the app rather than being written twice', () => {
  const page = render('?pkg=com.android.chrome&req=120', WEBVIEW_UA)
  assert.match(page.found, /needs 120 or newer/)
})
