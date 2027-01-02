// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Tests for the text of a failed request

import assert from 'node:assert/strict'
import test from 'node:test'
import { AxiosError } from 'axios'

import { apiErrorCode, getApiErrorMessage } from '@/lib/apiError'

const failure = (data: unknown, message = 'Request failed with status code 400') => {
  const err = new AxiosError(message)
  Object.assign(err, { response: { status: 400, data } })
  return err
}

const translate = (key: string) => (key === 'known_code' ? 'Translated' : key)

test('a translated code wins over the server text', () => {
  assert.equal(getApiErrorMessage(failure({ code: 'known_code', error: 'raw' }), 'fallback', translate), 'Translated')
})

test('an unknown code falls through to the server text', () => {
  assert.equal(getApiErrorMessage(failure({ code: 'other', error: 'raw' }), 'fallback', translate), 'raw')
})

test('an axios failure without a server text shows the fallback, never the transport message', () => {
  assert.equal(getApiErrorMessage(failure(undefined), 'fallback'), 'fallback')
  assert.equal(getApiErrorMessage(new AxiosError('Network Error'), 'fallback'), 'fallback')
})

test('a raw text body, such as a proxy error page, is never shown', () => {
  assert.equal(getApiErrorMessage(failure('<html>502 Bad Gateway</html>'), 'fallback'), 'fallback')
})

test('a plain error thrown by the client keeps its own message', () => {
  assert.equal(getApiErrorMessage(new Error('Local reason'), 'fallback'), 'Local reason')
})

test('nothing usable yields the fallback', () => {
  assert.equal(getApiErrorMessage(null, 'fallback'), 'fallback')
  assert.equal(getApiErrorMessage(failure({ error: '  ' }), ''), '')
})

test('the code of a refusal is read, and nothing else passes for one', () => {
  assert.equal(apiErrorCode(failure({ code: 'errors.resetLinkInvalid', error: 'raw' })), 'errors.resetLinkInvalid')
  for (const data of [{ code: 7 }, '<html>502 Bad Gateway</html>', undefined]) assert.equal(apiErrorCode(failure(data)), undefined)
  assert.equal(apiErrorCode(new Error('offline')), undefined)
})
