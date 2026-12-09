import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, it } from 'vitest'
import { readEnterprisePlatformOrigin } from '../scripts/enterprise-login-config.mjs'

let directory
let file

beforeEach(() => {
  directory = mkdtempSync(join(tmpdir(), 'dsh-enterprise-config-'))
  file = join(directory, 'enterprise-login.config.json')
})

afterEach(() => rmSync(directory, { recursive: true, force: true }))

it.each([
  [' https://PLATFORM.example.test:443/ ', 'https://platform.example.test'],
  ['http://192.168.10.10:8080/', 'http://192.168.10.10:8080']
])('embeds the canonical origin for %s', (platformOrigin, origin) => {
  writeFileSync(file, JSON.stringify({ platformOrigin }))
  expect(readEnterprisePlatformOrigin(file)).toBe(origin)
})

it('requires a valid project configuration file', () => {
  expect(() => readEnterprisePlatformOrigin(file)).toThrow('Create a valid enterprise-login.config.json')
  writeFileSync(file, '{')
  expect(() => readEnterprisePlatformOrigin(file)).toThrow('Create a valid enterprise-login.config.json')
})

it.each([
  undefined, '', 42, 'ftp://platform.example.test', 'http://platform.example.test', 'http://127.0.0.1',
  'https://user:secret@platform.example.test', 'https://platform.example.test/#', 'https://platform.example.test/?',
  'https://platform.example.test/login', 'https://platform.example.test/a/..'
])('rejects a missing or invalid platform origin %s', platformOrigin => {
  writeFileSync(file, JSON.stringify({ platformOrigin }))
  expect(() => readEnterprisePlatformOrigin(file)).toThrow('platformOrigin must be')
})
