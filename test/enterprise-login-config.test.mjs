import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { expect, it } from 'vitest'
import { parseEnterpriseBuildOptions } from '../scripts/enterprise-build-options.mjs'

const origin = 'https://platform.example.test'
const flag = '--ENTERPRISE_PLATFORM_ORIGIN='

it.each([undefined, '', ' \t ', 'false', ' false '])('locks and normalizes an origin with DESKTOP_TEST=%j', value => {
  const args = ['--ENTERPRISE_PLATFORM_ORIGIN', ' https://PLATFORM.example.test:443/ ']
  if (value !== undefined) args.push(`--DESKTOP_TEST=${value}`)
  expect(parseEnterpriseBuildOptions(args)).toEqual({ login: { configuredBase: origin }, forwarded: [] })
})

it('provides a default for editable builds and forwards existing options in order', () => {
  const forwarded = ['--win', '--x64', '--config', 'custom builder.cjs', '--config.directories.output=separate output']
  const args = [...forwarded.slice(0, 2), '--DESKTOP_TEST', 'true', ...forwarded.slice(2), flag + origin]
  expect(parseEnterpriseBuildOptions(args)).toEqual({ login: { defaultBase: origin }, forwarded })
  expect(parseEnterpriseBuildOptions(['--mode', 'development'])).toEqual({ login: {}, forwarded: ['--mode', 'development'] })
})

it.each([[], ['--DESKTOP_TEST=true'], [flag], [flag + ' \t ', '--DESKTOP_TEST=false']].map(args => ({ args })))('builds with no default for $args', ({ args }) => {
  expect(parseEnterpriseBuildOptions(args)).toEqual({ login: {}, forwarded: [] })
})

it.each(['http://192.168.10.10:8080/', 'http://[fd12:3456::1]:8080/'])('accepts supported private IP origins %s', input => {
  expect(parseEnterpriseBuildOptions([flag + input]).login).toEqual({ configuredBase: input.slice(0, -1) })
})

it.each([
  'ftp://platform.example.test', 'http://platform.example.test', 'http://127.0.0.1',
  'https://user:fixture-canary@platform.example.test', 'https://platform.example.test/#', 'https://platform.example.test/?',
  'https://platform.example.test/login', 'https://platform.example.test/a/..', 'https://plat\tform.example.test',
  'https://platform.example.test:'
])('rejects an invalid origin with a static diagnostic', input => {
  expect(() => parseEnterpriseBuildOptions([flag + input])).toThrow('--ENTERPRISE_PLATFORM_ORIGIN must be')
  expect(() => parseEnterpriseBuildOptions([flag + input])).not.toThrow(input)
})

it.each(['TRUE', 'no', '0', '1', 'fixture-canary'])('rejects an invalid explicit test mode', input => {
  expect(() => parseEnterpriseBuildOptions([`--DESKTOP_TEST=${input}`])).toThrow('--DESKTOP_TEST must be true, false, or blank.')
})

it('fails ambiguous arguments before starting prerequisites or the builder', () => {
  const script = fileURLToPath(new URL('../scripts/desktop-build.mjs', import.meta.url))
  const result = spawnSync(process.execPath, [script, 'build', flag + 'https://user:fixture-canary@platform.example.test'], { encoding: 'utf8' })
  expect(result.status).toBe(1)
  expect(result.stderr).toContain('--ENTERPRISE_PLATFORM_ORIGIN must be')
  expect(result.stderr).not.toContain('fixture-canary')
  expect(result.stdout).toBe('')
  expect(() => parseEnterpriseBuildOptions(['--DESKTOP_TEST', '--x64'])).toThrow('requires a value')
  expect(() => parseEnterpriseBuildOptions(['--DESKTOP_TEST=true', '--DESKTOP_TEST=false'])).toThrow('only once')
})

it.each([
  ['package:win', 'package-win production --win --x64'],
  ['package:test:win', 'package-win delivery-test --win --x64'],
  ['package:mac:arm64', 'package production --mac --arm64'],
  ['package:mac:x64', 'package production --mac --x64'],
  ['package:test:mac:arm64', 'package delivery-test --mac --arm64'],
  ['package:test:mac:x64', 'package delivery-test --mac --x64']
])('%s uses the parameter-aware entry without changing builder defaults', (entry, target) => {
  const { scripts } = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'))
  expect(scripts[entry]).toContain(`desktop-build.mjs ${target} --publish never`)
  expect(scripts[entry].includes('electron-builder.test.cjs')).toBe(entry.includes(':test:'))
})
