import { readFile } from 'node:fs/promises'
import path from 'node:path'
import sharp from 'sharp'
import { describe, expect, it } from 'vitest'

const projectRoot = path.resolve(import.meta.dirname, '..')
const build = (...segments: string[]) => path.join(projectRoot, 'build', ...segments)

async function alphaBounds(file: string | Buffer) {
  const { data, info } = await sharp(file).ensureAlpha().raw().toBuffer({ resolveWithObject: true })
  let left = info.width
  let top = info.height
  let right = -1
  let bottom = -1

  for (let y = 0; y < info.height; y += 1) {
    for (let x = 0; x < info.width; x += 1) {
      if (data[(y * info.width + x) * info.channels + 3] === 0) continue
      left = Math.min(left, x)
      top = Math.min(top, y)
      right = Math.max(right, x)
      bottom = Math.max(bottom, y)
    }
  }

  return { left, top, right, bottom }
}

async function icnsPngFrames(file: string) {
  const icns = await readFile(file)
  expect(icns.subarray(0, 4).toString('ascii')).toBe('icns')
  expect(icns.readUInt32BE(4)).toBe(icns.length)

  let offset = 8
  const frames = new Map<string, Buffer>()
  while (offset < icns.length) {
    const type = icns.subarray(offset, offset + 4).toString('ascii')
    const length = icns.readUInt32BE(offset + 4)
    expect(length).toBeGreaterThan(8)
    expect(offset + length).toBeLessThanOrEqual(icns.length)
    const payload = icns.subarray(offset + 8, offset + length)
    if (payload.subarray(1, 4).toString('ascii') === 'PNG') frames.set(type, payload)
    offset += length
  }

  expect(offset).toBe(icns.length)
  return frames
}

describe('TanTan-AI brand assets', () => {
  it('keeps the supplied Xiaolan brand artwork as the authoritative source', async () => {
    const mark = await readFile(build('brand-mark.svg'), 'utf8')
    const inverse = await readFile(build('brand-mark-dark.svg'), 'utf8')
    const appIcon = await readFile(build('app-icon.svg'), 'utf8')

    for (const artwork of [mark, inverse, appIcon]) {
      expect(artwork).toContain('TanTan-AI')
      expect(artwork).toContain('viewBox="0 0 512 512"')
      expect(artwork).toContain('data:image/png;base64,')
    }
    expect(await readFile(build('logo-light.svg'), 'utf8')).toBe(mark)
    expect(mark).not.toContain('#009BC9')
    expect(mark).not.toContain('<rect')
  })

  it('uses the application icon while preserving blue for ordinary mobile UI', async () => {
    const desktopBrand = await readFile(
      path.join(projectRoot, 'packages', 'dtt-desktop-ui', 'client.js'),
      'utf8'
    )
    const mobilePages = await readFile(
      path.join(projectRoot, 'src', 'main', 'mobile', 'lan-mobile-pages.ts'),
      'utf8'
    )

    expect(desktopBrand).toContain("'/dsh-desktop-logo-light.png'")
    expect(desktopBrand).toContain("'/dsh-desktop-logo-dark.png'")
    expect(desktopBrand).not.toContain('BISHENG_MARK_PATHS')
    expect(mobilePages).toContain('--brand:#4d6bfe')
  })

  it('ships correctly sized raster derivatives', async () => {
    const cases = [
      [build('app-icon.png'), 1024, 1024],
      [build('icon.png'), 1024, 1024],
      [build('logo-light.png'), 240, 240],
      [build('logo-dark.png'), 240, 240]
    ] as const
    for (const [file, width, height] of cases) {
      await expect(sharp(file).metadata()).resolves.toMatchObject({ width, height })
    }
  })

  it('renders the supplied application artwork into the web and mobile icons', async () => {
    const transparent = await sharp(build('app-icon.png')).resize(240, 240).ensureAlpha().raw().toBuffer()
    const lightLogo = await sharp(build('logo-light.png')).ensureAlpha().raw().toBuffer()
    const darkLogo = await sharp(build('logo-dark.png')).ensureAlpha().raw().toBuffer()
    expect(lightLogo.equals(transparent)).toBe(true)
    expect(darkLogo.equals(transparent)).toBe(true)
    expect((await readFile(build('logo-light.png'))).equals(await readFile(build('logo-dark.png')))).toBe(true)

    const opaque = await sharp(build('icon.png')).metadata()
    expect(opaque.hasAlpha).toBe(false)
    const transparentMeta = await sharp(build('app-icon.png')).metadata()
    expect(transparentMeta.hasAlpha).toBe(true)

    const frontend = path.join(projectRoot, 'node_modules', '@deepseek-ai', 'dsh-web-frontend', 'dist')
    expect((await readFile(path.join(frontend, 'dsh-desktop-logo.png'))).equals(await readFile(build('icon.png')))).toBe(true)
    for (const mode of ['light', 'dark']) {
      expect((await readFile(path.join(frontend, `dsh-desktop-logo-${mode}.png`))).equals(await readFile(build(`logo-${mode}.png`)))).toBe(true)
    }
  })

  it('keeps the supplied transparent icon proportions and opaque square backdrop', async () => {
    await expect(alphaBounds(build('app-icon.png'))).resolves.toEqual({
      left: 0,
      top: 7,
      right: 1022,
      bottom: 1023
    })
    await expect(alphaBounds(build('icon.png'))).resolves.toEqual({
      left: 0,
      top: 0,
      right: 1023,
      bottom: 1023
    })
  })

  it('ships the supplied Xiaolan macOS icon frames', async () => {
    const frames = await icnsPngFrames(build('icon.icns'))
    const sizes = { ic11: 32, ic12: 64, ic07: 128, ic08: 256, ic13: 256, ic09: 512, ic14: 512, ic10: 1024 }
    expect(new Set(frames.keys())).toEqual(new Set(Object.keys(sizes)))
    for (const [type, size] of Object.entries(sizes)) {
      const frame = frames.get(type)
      expect(frame).toBeDefined()
      await expect(sharp(frame).metadata()).resolves.toMatchObject({ width: size, height: size })
    }
  })

  it('ships every supplied Xiaolan Windows icon size with valid offsets', async () => {
    const ico = await readFile(build('icon.ico'))
    expect(ico.readUInt16LE(0)).toBe(0)
    expect(ico.readUInt16LE(2)).toBe(1)
    const sizes = [16, 20, 24, 32, 40, 48, 64, 96, 128, 256]
    expect(ico.readUInt16LE(4)).toBe(sizes.length)
    let offset = 6 + sizes.length * 16
    for (const [index, size] of sizes.entries()) {
      const entry = 6 + index * 16
      expect(ico.readUInt8(entry) || 256).toBe(size)
      expect(ico.readUInt8(entry + 1) || 256).toBe(size)
      expect(ico.readUInt16LE(entry + 6)).toBe(32)
      expect(ico.readUInt32LE(entry + 12)).toBe(offset)
      const length = ico.readUInt32LE(entry + 8)
      const frame = ico.subarray(offset, offset + length)
      await expect(sharp(frame).metadata()).resolves.toMatchObject({ width: size, height: size })
      expect(frame.length).toBeGreaterThan(0)
      offset += length
    }
    expect(offset).toBe(ico.length)
  })

  it('uses the bundled startup animation and dynamic product name', async () => {
    const splash = await readFile(build('splash.html'), 'utf8')

    expect(splash).toContain('startup-whale.gif')
    expect(splash).toContain('DSH Desktop')
    expect(splash).toContain("new URLSearchParams(location.search).get('productName')")
    await expect(sharp(build('icon.png')).metadata()).resolves.toMatchObject({ format: 'png' })
    await expect(sharp(build('startup-whale.gif')).metadata()).resolves.toMatchObject({ width: 480, height: 276, format: 'gif' })
  })

  it('records actual manifest dimensions', async () => {
    const installer = await readFile(
      path.join(projectRoot, 'scripts', 'release', 'install-brand-assets.mjs'),
      'utf8'
    )

    expect(installer).toContain('readPngDimensions(iconContents')
    expect(installer).not.toContain("target.sizes = '1254x1254'")
  })
})
