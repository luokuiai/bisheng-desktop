import { mkdir, mkdtemp, readFile, readdir, rm, symlink, truncate, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Readable, Writable } from 'node:stream'
import { Context } from '@deepseek-ai/cordis'
import { parseEntryYaml } from '@deepseek-ai/cordis-plugin-include'
import { Loader } from '@deepseek-ai/cordis-plugin-loader'
import AgentPresetRegistry from '@deepseek-ai/dsh-agent-preset-registry'
import * as connection from '@deepseek-ai/dsh-client-connection'
import { SessionProjectionRegistry } from '@deepseek-ai/dsh-session-projection'
import { SystemPrompt } from '@deepseek-ai/dsh-system-prompt'
import { strFromU8, unzipSync } from 'fflate'
import { expect, it, onTestFinished, vi } from 'vitest'
import * as desktop from '../packages/dtt-desktop-ui/index.js'

const id = 'transfer-test'
const composition = "- id: persona\n  name: '@deepseek-ai/dsh-persona'\n  config:\n    prefix: Temporary preset\n"
const mime = 'application/vnd.dsh.preset+zip'
const download = `/api/agent-preset.export?agentPreset=${id}`
const upload = '/api/agent-preset.import'
const url = path => new URL(path, 'http://127.0.0.1')

async function tempHome() {
  const root = await mkdtemp(join(tmpdir(), 'dtt-preset-'))
  onTestFinished(() => rm(root, { recursive: true, force: true }))
  vi.stubEnv('DSH_HOME', root)
  onTestFinished(() => vi.unstubAllEnvs())
  return root
}

async function fixture() {
  const root = await tempHome()
  const document = join(root, id, 'agent.cordis.yml')
  await mkdir(join(root, id))
  await writeFile(document, composition)
  const ctx = new Context()
  onTestFinished(() => ctx.fiber.dispose())
  ctx.provide('sessionProjections', {})
  ctx.provide('agentPresets', {
    roots: [{ path: root, trust: 'user' }],
    async resolve(key) {
      if (key !== id) throw new Error('Unknown preset')
      return { id, path: document, trust: 'user' }
    },
    async readDocument(key) {
      expect(key).toBe(id)
      return { agentPreset: id, name: 'Temporary preset', content: await readFile(document, 'utf8') }
    }
  })
  return { root, ...await startDesktop(ctx) }
}

async function startDesktop(ctx) {
  const routes = []
  ctx.provide('webServer', { register(route) {
    routes.push(route)
    return () => routes.splice(routes.indexOf(route), 1)
  } })
  await ctx.plugin(connection)
  const ui = ctx.plugin(desktop)
  await ui
  const api = routes.find(route => route.path === '/api')
  expect(api).toMatchObject({ auth: 'required', kind: 'prefix' })
  const handler = ctx.connection.createSharedFetchHandler('/api')
  const owner = ctx.connection.browserPeer
  // The injected scope finishes scanning the home before registering its routes.
  await expect.poll(() => handler.requestBodyMode({ method: 'POST', url: url(upload) }), {
    interval: 10, timeout: 3_000
  }).toBe('streaming')

  // Exercise the real node:http bridge in memory. Calling route.fetch directly
  // would miss a streaming GET/HEAD failing during Request construction.
  async function send(method, path, body, headers = {}) {
    const req = Readable.from(body ? [body] : [], { objectMode: false })
    Object.assign(req, { method, url: path, headers })
    const chunks = []
    const res = new Writable({
      write(chunk, _, done) {
        chunks.push(chunk)
        done()
      }
    })
    res.writeHead = (status, headers) => Object.assign(res, { status, headers })
    await api.handler(req, res, owner)
    expect(res.writableEnded).toBe(true)
    return { status: res.status, headers: res.headers, body: Buffer.concat(chunks) }
  }
  return { ui, handler, owner, send }
}

it('exports a ZIP through the Desktop connection and previews the same upload without installing it', async () => {
  const { root, handler, send } = await fixture()
  expect(handler.requestBodyMode({ method: 'GET', url: url(download) })).toBe('buffered')
  const exported = await send('GET', download)
  expect(exported.status).toBe(200)
  expect(exported.headers).toMatchObject({
    'content-type': mime, 'content-disposition': `attachment; filename="${id}.dshpreset"`, 'cache-control': 'no-store'
  })
  const archive = unzipSync(exported.body)
  expect(JSON.parse(strFromU8(archive['manifest.json']))).toMatchObject({ format: 'dsh-preset', id })
  expect(strFromU8(archive['preset/agent.cordis.yml'])).toBe(composition)
  const preview = await send('POST', upload, exported.body, { 'content-type': mime })
  expect(preview.status).toBe(200)
  expect(JSON.parse(preview.body.toString())).toMatchObject({
    ok: true, agentPreset: id, name: 'Temporary preset', conflict: true, installed: false
  })
  expect(await readdir(root)).toEqual([id])
  expect(await readFile(join(root, id, 'agent.cordis.yml'), 'utf8')).toBe(composition)
})

it('keeps HEAD bodyless and rejects malformed export IDs', async () => {
  const { handler, send } = await fixture()
  expect(handler.requestBodyMode({ method: 'HEAD', url: url(download) })).toBe('buffered')
  const head = await send('HEAD', download)
  expect(head.status).toBe(200)
  expect(head.headers['content-type']).toBe(mime)
  expect(head.body.length).toBe(0)
  expect((await send('GET', '/api/agent-preset.export?agentPreset=bad%20id')).status).toBe(400)
})

it('rejects oversized and unsupported uploads before reading the request body', async () => {
  const { handler, owner } = await fixture()
  for (const [status, headers] of [
    [413, { 'content-type': mime, 'content-length': String(16 * 1024 * 1024 + 1) }],
    [415, { 'content-type': 'text/plain' }]
  ]) {
    const request = new Request(url(upload), { method: 'POST', headers, body: 'unread' })
    expect((await handler.fetch(request, owner)).status).toBe(status)
    expect(request.bodyUsed).toBe(false)
  }
})

it('retains the connection owner check and exact allowed methods for both routes', async () => {
  const { handler, owner } = await fixture()
  const guest = { principal: { kind: 'guest' } }
  for (const [method, path] of [['GET', download], ['HEAD', download], ['POST', upload]]) {
    expect((await handler.fetch(new Request(url(path), { method }), guest)).status).toBe(403)
  }
  for (const [method, path] of [['POST', download], ['GET', upload]]) {
    expect((await handler.fetch(new Request(url(path), { method }), owner)).status).toBe(404)
  }
})

async function startWithRegistry() {
  const ctx = new Context()
  onTestFinished(() => ctx.fiber.dispose())
  ctx.provide('agents', { list: () => [], get: () => undefined })
  for (const plugin of [SessionProjectionRegistry, Loader, SystemPrompt]) await ctx.plugin(plugin)
  await ctx.plugin(AgentPresetRegistry, { default: id })
  const presets = ctx.agentPresets
  const release = await presets.register({
    id, name: 'Temporary preset', description: 'Desktop round trip', plugins: parseEntryYaml(composition)
  })
  ctx.effect(() => release)
  return { ctx, presets, ...await startDesktop(ctx) }
}

it('loads only installed Desktop packages on restart and releases them on unload', async () => {
  const home = await tempHome()
  const root = join(home, 'desktop-presets')
  const target = 'z-imported'
  const first = await startWithRegistry()
  const exported = await first.send('GET', download)
  expect(exported.status).toBe(200)
  const preview = `${upload}?agentPreset=${target}`
  const install = `${preview}&install=1`
  const post = path => first.send('POST', path, exported.body, { 'content-type': mime })
  expect(JSON.parse((await post(preview)).body.toString())).toMatchObject({
    ok: true, agentPreset: target, conflict: false, installed: false
  })
  await expect(readdir(root)).rejects.toMatchObject({ code: 'ENOENT' })
  const installed = await post(install)
  expect(installed.status).toBe(200)
  expect(JSON.parse(installed.body.toString())).toMatchObject({
    ok: true, agentPreset: target, installed: true, restartRequired: true
  })
  expect(await readdir(root)).toEqual([target])
  expect((await post(install)).status).toBe(409)
  expect((await first.presets.list()).map(row => row.id)).toEqual([id])
  await first.ctx.fiber.dispose()

  const put = async (folder, content = composition) => {
    await mkdir(folder, { recursive: true })
    await writeFile(join(folder, 'agent.cordis.yml'), content)
  }
  const web = join(home, '.agent-presets', 'web-only')
  await put(web)
  await put(join(root, 'a-invalid'), 'not: a list')
  await put(join(root, 'b-broken'), 'invalid: [')
  await put(join(root, 'c-plain'))
  await put(join(root, 'bad-metadata'))
  await writeFile(join(root, 'bad-metadata', 'preset.yml'), 'name: [')
  await put(join(root, 'oversized'))
  await truncate(join(root, 'oversized', 'agent.cordis.yml'), 12 * 1024 * 1024 + 1)
  await put(join(root, id))
  for (const reserved of ['standard', 'minimal', 'ptc', 'cordis', 'desktop-repair']) {
    await put(join(root, reserved))
  }
  await put(join(root, 'Invalid_Name'))
  await symlink(web, join(root, 'directory-link'), process.platform === 'win32' ? 'junction' : 'dir')
  if (process.platform !== 'win32') {
    const linked = join(root, 'file-link')
    await mkdir(linked)
    await symlink(join(web, 'agent.cordis.yml'), join(linked, 'agent.cordis.yml'))
  }

  const second = await startWithRegistry()
  const rows = new Map((await second.presets.list()).map(row => [row.id, row]))
  expect([...rows.keys()].sort()).toEqual(['c-plain', id, target])
  expect(rows.get('c-plain')).toMatchObject({ name: 'c-plain', description: '' })
  expect(rows.get(id)).toMatchObject({ name: 'Temporary preset', description: 'Desktop round trip' })
  expect(rows.get(target)).toMatchObject({ name: 'Temporary preset', description: 'Desktop round trip' })
  expect(await second.presets.resolve(target)).toEqual({ id: target })
  const document = await second.presets.readDocument(target)
  expect(parseEntryYaml(document.content)).toEqual(parseEntryYaml(composition))
  expect((await second.send('GET', `/api/agent-preset.export?agentPreset=${target}`)).status).toBe(200)
  await second.ui.dispose()
  expect((await second.presets.list()).map(row => row.id)).toEqual([id])
  expect((await second.send('GET', download)).status).toBe(404)
})
