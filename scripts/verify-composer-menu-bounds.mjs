import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { createRequire } from 'node:module'
import { cp, mkdtemp, readFile, rm, writeFile, mkdir } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { build } from 'esbuild'

// Native Chromium checks the installed menu, material and layout hook together.
// Account services are replaced by an in-memory menu store.
const root = resolve(import.meta.dirname, '..')
const temporary = await mkdtemp(join(tmpdir(), 'dsh-composer-menu-'))
const evidence = resolve(process.env.DSH_MENU_EVIDENCE ?? join(temporary, 'evidence'))
await mkdir(evidence, { recursive: true })
const region = (source, name) => {
  const start = source.indexOf(`//#region lib/types/${name}.js`)
  const end = source.indexOf('//#endregion', start)
  assert.ok(start >= 0 && end > start, `Installed runtime region: ${name}`)
  return source.slice(start, end)
}
try {
  const trigger = await readFile(join(process.env.DSH_MENU_SOURCE ?? root, 'node_modules/@deepseek-ai/dsh-client-ui-input-trigger/lib/client.js'), 'utf8')
  const commands = await readFile(join(root, 'node_modules/@deepseek-ai/dsh-client-ui-commands/lib/client.js'), 'utf8')
  const primitives = await readFile(join(root, 'node_modules/@deepseek-ai/dsh-client-ui-primitives/lib/index.js'), 'utf8')
  const theme = await readFile(join(root, 'node_modules/@deepseek-ai/dsh-client-ui-theme/lib/client.js'), 'utf8')
  const conversation = await readFile(join(root, 'node_modules/@deepseek-ai/dsh-client-ui-conversation/lib/client.js'), 'utf8')
  const attachment = await readFile(join(root, 'node_modules/@deepseek-ai/dsh-client-ui-attachment/lib/client.js'), 'utf8')
  const office = await readFile(join(root, 'node_modules/dsh-desktop-office/client.js'), 'utf8')
  const ppt = await readFile(join(root, 'node_modules/dsh-ppt-composer/lib/client.js'), 'utf8')
  const inputBarStyles = ['css$1', 'pptAccessoryCss', 'composerAlignCss'].map(name => {
    const declaration = conversation.split('\n').find(line => line.trimStart().startsWith('const ' + name + ' = ".uV2eYG_'))
    assert.ok(declaration, `Installed InputBar stylesheet: ${name}`)
    return JSON.parse(declaration.slice(declaration.indexOf('= ') + 2, -1))
  }).join('')
  const cornerShape = theme.match(/var corner_shape_css_default = ("[^\n]+");/)?.[1]
  assert.ok(cornerShape, 'Installed Harness corner shape stylesheet')
  const workspace = join(root, 'packages/dsh-desktop-client-ui/workspace')
  const prepared = join(root, 'node_modules/@deepseek-ai/dsh-web-frontend/dist/desktop-workspace')
  await Promise.all(['workspace.css', 'workspace-chrome.css', 'work-conversation.css'].map(file => cp(join(prepared, file), join(temporary, file))))
  const styleStart = trigger.indexOf('\t\tconst css = ')
  const styleEnd = trigger.indexOf('//#endregion', styleStart)
  assert.ok(styleStart >= 0 && styleEnd > styleStart)
  const commandStyleStart = commands.indexOf('\t\tconst css = ')
  const commandStyleEnd = commands.indexOf('//#endregion', commandStyleStart)
  assert.ok(commandStyleStart >= 0 && commandStyleEnd > commandStyleStart)
  await build({ stdin: { resolveDir: root, loader: 'jsx', contents: `
    import * as react from 'react'
    import React from 'react'
    import { Fragment, forwardRef, useEffect, useId, useRef, useState, useLayoutEffect } from 'react'
    import * as react_jsx_runtime from 'react/jsx-runtime'
    import { jsx, jsxs } from 'react/jsx-runtime'
    import { createRoot } from 'react-dom/client'
    import { createPortal, flushSync } from 'react-dom'
    import { RadioDot } from '@/components/base/radio/radio'
    import { ChatComposerLoader } from '@/chat-controls'
    import css$14 from './node_modules/@deepseek-ai/dsh-client-ui-primitives/lib/MenuSurface.module.css'
    import css$34 from './node_modules/@deepseek-ai/dsh-client-ui-primitives/lib/ImageLightbox.module.css'
    const clsx = (...values) => values.filter(Boolean).join(' ')
    const IconCloseOutlineRegular = () => null
    ${region(primitives, 'ImageLightbox')}
    ${['overlay-top-margin', 'useAnchoredMaxHeight', 'MenuSurface'].map(name => region(primitives, name)).join('\n')}
    const _deepseek_ai_dsh_client_ui_primitives = { MenuSurface, useAnchoredMaxHeight, observeStickyMenuGroups() {} }
    ${trigger.slice(styleStart, styleEnd)}
    ${region(trigger, 'core/menu')}
    ${region(trigger, 'client/MenuView')}
    const CommandPopup = (() => {
      ${commands.slice(commandStyleStart, commandStyleEnd)}
      ${region(commands, 'client/option-groups')}
      ${region(commands, 'client/popup')}
      ${region(commands, 'client/PopupSelectView')}
      return PopupSelectView
    })()
    window.addEventListener('error', event => console.error(JSON.stringify(window.scenario) + ' ' + event.error?.stack))
    const root = createRoot(document.getElementById('root'))
    const frame = () => new Promise(resolve => requestAnimationFrame(resolve))
    const settle = async () => { for (let i = 0; i < 5; i++) await frame() }
    let state, listeners
    const dispatch = event => { state = menuReduce(state, event); listeners.forEach(fn => fn()) }
    const measure = () => {
      const menu = document.querySelector('[data-trigger-menu]')
      const list = document.querySelector('[role=listbox]')
      const bounds = menu.getBoundingClientRect()
      const clip = document.querySelector('.scroller').getBoundingClientRect()
      return { top: bounds.top, bottom: bounds.bottom, height: bounds.height, clipTop: clip.top,
        maxHeight: parseFloat(menu.style.maxHeight), scrollTop: list.scrollTop, fontSize: parseFloat(getComputedStyle(list.querySelector('[role=option]')).fontSize),
        fits: bounds.top >= clip.top - 1 && bounds.bottom <= clip.bottom + 1 }
    }
    const rowVisible = row => {
      const r = row.getBoundingClientRect(), l = row.parentElement.getBoundingClientRect()
      const c = document.querySelector('.scroller').getBoundingClientRect()
      const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)
      return r.top >= Math.max(l.top, c.top) - 1 && r.bottom <= Math.min(l.bottom, c.bottom) + 1 && row.contains(hit)
    }
    window.setup = async ({ font, phase, theme }) => {
      flushSync(() => root.render(null))
      window.scenario = { font, phase, theme, width: innerWidth, height: innerHeight }
      document.body.toggleAttribute('data-ds-dark-theme', theme === 'dark')
      document.documentElement.style.setProperty('--fixture-font', font + 'px')
      listeners = new Set()
      state = { open: false, hit: null, generation: 1, groups: [], highlight: null }
      const empty = new Map()
      flushSync(() => root.render(<section className="work">
        <header>聊天　　工作</header><div className={'scroller ' + phase}>
          {phase === 'active' && <div className="history">Existing conversation</div>}
          <div className="seat"><div data-composer-card className="card">
            <div className="anchor"><MenuView menu={{ subscribe: fn => { listeners.add(fn); return () => listeners.delete(fn) }, getSnapshot: () => state }}
              headers={{ subscribe: () => () => {}, getSnapshot: () => empty }} t={key => key}
              onPick={(source, index) => { window.picked = index }} onCrumb={() => {}}
              onDismiss={() => { state = { ...state, open: false }; listeners.forEach(fn => fn()) }}
              onHover={(source, index) => dispatch({ type: 'hover', source, index })} /></div>
            <textarea aria-label="Message" defaultValue="Preserved draft" />
            <button id="add" onClick={() => {
              state = { ...state, open: true, groups: [{ source: 'commands', status: 'ready',
                items: Array.from({ length: 18 }, (_, i) => ({ name: 'command-' + i, label: '菜单选项 ' + i, section: i < 4 ? '添加' : '指令' })) }],
                highlight: { source: 'commands', index: 0 } }
              listeners.forEach(fn => fn())
            }}>＋</button>
          </div></div>
        </div></section>))
      if (phase === 'active') document.querySelector('.scroller').scrollTop = 9999
      document.querySelector('textarea').style.height = '78px'
      document.getElementById('add').click()
      await settle()
      const initial = measure()
      const list = document.querySelector('[role=listbox]'), rows = list.querySelectorAll('[role=option]')
      list.scrollTop = 0
      await settle()
      const firstVisible = rowVisible(rows[0])
      list.scrollTop = list.scrollHeight
      await settle()
      const lastVisible = rowVisible(rows[rows.length - 1])
      // Keyboard wrap must reveal both ends inside the same clipped list.
      dispatch({ type: 'move', dir: -1 }); await settle()
      const keyboardLast = rowVisible(rows[rows.length - 1])
      dispatch({ type: 'move', dir: 1 }); await settle()
      const keyboardFirst = rowVisible(rows[0])
      rows[0].dispatchEvent(new MouseEvent('mousedown', { bubbles: true }))
      return { ...initial, firstVisible, lastVisible, keyboardLast, keyboardFirst,
        picked: window.picked, draft: document.querySelector('textarea').value }
    }
    window.checkWorkMenuTypography = async () => {
      document.body.dataset.dshWorkspaceScene = 'chat'
      await window.setup({ font: 13, phase: 'hero', theme: 'light' })
      state = { ...state, hit: { trigger: '/' }, groups: [{ source: 'commands', status: 'ready', items: [{
        name: 'goal', label: '目标', description: '设置或查看长期任务目标', section: '添加',
        icon: () => <svg width="14" height="14" />
      }] }] }
      listeners.forEach(fn => fn())
      await settle()
      const row = document.querySelector('[data-trigger-menu="/"] [role=option]')
      const name = [...row.children].find(child => child.textContent === '目标')
      const section = document.querySelector('[data-trigger-menu="/"] [role=presentation]')
      const description = row.querySelector('[data-trigger-detail=description]')
      const alias = row.querySelector('[data-trigger-detail=alias]')
      return {
        nameFont: getComputedStyle(name).fontSize, nameWeight: getComputedStyle(name).fontWeight,
        descriptionFont: getComputedStyle(description).fontSize, descriptionWeight: getComputedStyle(description).fontWeight,
        aliasFont: getComputedStyle(alias).fontSize, aliasWeight: getComputedStyle(alias).fontWeight,
        sectionFont: getComputedStyle(section).fontSize, sectionWeight: getComputedStyle(section).fontWeight,
        iconSize: getComputedStyle(row.querySelector('svg')).width
      }
    }
    window.resizeCheck = async () => { await settle(); return measure() }
    window.growCheck = async () => {
      document.querySelector('textarea').style.height = '170px'
      document.documentElement.style.setProperty('--fixture-font', '26px')
      await settle()
      const result = measure(), list = document.querySelector('[role=listbox]'), rows = list.querySelectorAll('[role=option]')
      list.scrollTop = 0; await settle()
      result.firstVisible = rowVisible(rows[0])
      list.scrollTop = list.scrollHeight; await settle()
      result.lastVisible = rowVisible(rows[rows.length - 1])
      return result
    }
    window.checkWorkspaceMenus = async () => {
      flushSync(() => root.render(null))
      document.body.dataset.dshWorkspaceScene = 'chat'
      const options = [{ id: 'word', label: 'Word', detail: 'Create a document' }]
      const snapshot = { open: true, status: 'ready', command: 'skills', options, search: '', searchLabels: null,
        active: 0, confirming: null, error: null, submitting: false }
      const popup = { state: { subscribe: () => () => {}, getSnapshot: () => snapshot } }
      flushSync(() => root.render(<section className="work">
        <div className="dshWorkspacePortal"><RadioDot className="dshModelPickerRadio" selected /></div>
        <div className="submenu-anchor"><CommandPopup popup={popup} t={key => key} /></div>
      </section>))
      await settle()
      const card = document.querySelector('[data-dsh-command-popup]')
      if (!card) throw new Error('Installed CommandPopup did not render the desktop style hook')
      const search = card.querySelector('input')
      const radio = document.querySelector('.dshModelPickerRadio')
      const marker = radio.lastElementChild
      const cardStyle = getComputedStyle(card)
      return {
        menuWidth: card.offsetWidth, radius: cardStyle.borderRadius, animation: cardStyle.animationName,
        material: cardStyle.getPropertyValue('--dsw-menu-backdrop-filter').trim(),
        focused: document.activeElement === search, searchShape: getComputedStyle(search).cornerShape,
        rowFont: getComputedStyle(card.querySelector('[role=option]')).fontSize,
        labelFont: getComputedStyle(card.querySelector('[role=option] > span > span')).fontSize,
        labelWeight: getComputedStyle(card.querySelector('[role=option] > span > span')).fontWeight,
        detailFont: getComputedStyle(card.querySelector('[data-dsh-command-detail]')).fontSize,
        detailWeight: getComputedStyle(card.querySelector('[data-dsh-command-detail]')).fontWeight,
        radioShapes: [...radio.children].map(layer => getComputedStyle(layer).cornerShape),
        radioSize: radio.offsetWidth, markerTop: marker.offsetTop, markerLeft: marker.offsetLeft
      }
    }
    window.checkComposerLight = async () => {
      document.body.dataset.dshWorkspaceScene = 'chat'
      const results = []
      for (const [lines, running] of [[1, false], [2, true], [8, true], [9, true], [24, false]]) {
        flushSync(() => root.render(<div id="dsh-panel-work">
          <div className="uV2eYG_card" data-composer-card="" style={{ width: 480 }}>
            <div className="uV2eYG_promptRow">
              <ChatComposerLoader running={running} />
              <div className="uV2eYG_scroll"><div className="uV2eYG_grow">
                <div className="uV2eYG_input" contentEditable suppressContentEditableWarning>
                  {Array.from({ length: lines }, (_, index) => <p key={index}>Draft line {index + 1}</p>)}
                </div>
              </div></div>
            </div>
            <div className="uV2eYG_row">
              <button className="uV2eYG_add">＋</button><button className="uV2eYG_primary">↑</button>
            </div>
          </div>
        </div>))
        await settle()
        const prompt = document.querySelector('.uV2eYG_promptRow')
        const clip = prompt.querySelector('.dshWorkComposerLoader svg').parentElement
        const stroke = clip.querySelector('rect')
        const scroll = prompt.querySelector('.uV2eYG_scroll')
        scroll.scrollTop = scroll.scrollHeight
        const bounds = prompt.getBoundingClientRect()
        const scrollBounds = scroll.getBoundingClientRect()
        const lastLine = scroll.querySelector('p:last-child').getBoundingClientRect()
        const controlsAtBottom = ['.uV2eYG_add', '.uV2eYG_primary'].every(selector => {
          const button = document.querySelector(selector).getBoundingClientRect()
          return Math.abs(bounds.bottom - button.bottom - 8) < 1
        })
        results.push({
          lines, running, width: bounds.width, height: bounds.height, controlsAtBottom,
          fullWidthEditor: scrollBounds.left - bounds.left === 12,
          scrolled: scroll.scrollTop > 0, lastLineVisible: lastLine.bottom <= scrollBounds.bottom,
          radius: getComputedStyle(prompt).borderRadius,
          shape: getComputedStyle(prompt).cornerShape,
          clipShape: getComputedStyle(clip).cornerShape,
          clipOverflow: getComputedStyle(clip).overflow,
          clipHeight: clip.clientHeight,
          strokeRadius: Number(stroke.getAttribute('rx'))
        })
      }
      const editor = document.querySelector('.uV2eYG_input')
      const prompt = editor.closest('.uV2eYG_promptRow')
      // This draft wraps beside the controls but fits in the widened editor.
      // Repeated layout measurements must keep the expanded state stable.
      const sample = document.createElement('p')
      sample.textContent = 'M'.repeat(34)
      editor.replaceChildren(sample)
      await settle()
      const wrapped = prompt.hasAttribute('data-dsh-multiline')
      sample.textContent = 'Short draft'
      await settle()
      const compactAgain = !prompt.hasAttribute('data-dsh-multiline')
      if (!wrapped || !compactAgain) throw new Error('Natural wrapping must expand the composer and a short draft must collapse it')
      return results
    }
    window.checkWorkMenuAnchor = async () => {
      document.body.dataset.dshWorkspaceScene = 'chat'
      const render = (top, submenu = false) => flushSync(() => root.render(<div id="dsh-panel-work" style={{ position: 'fixed', inset: '0', overflow: 'hidden' }}>
        <div className="wSkVaW_root" data-phase="active">
          <div className="wSkVaW_composerSeat" style={{ '--dsh-chat-content-width': '640px' }}>
            <div className="uV2eYG_card" data-composer-card="" style={{ position: 'absolute', top, left: 12 }}>
              <div className="uV2eYG_overlayAnchor">
                <div {...(submenu ? { 'data-dsh-command-popup': '' } : { 'data-trigger-menu': '/' })}
                  className={submenu ? 'mufS8W_card' : '_3e4SsG_menu'} style={{ height: 390 }}>Menu</div>
              </div>
              <div className="uV2eYG_promptRow">
                <ChatComposerLoader running={false} />
                <div className="uV2eYG_scroll"><div className="uV2eYG_input" contentEditable>
                  <p>First line</p><p>Second line</p>
                </div></div>
              </div>
              <button className="uV2eYG_add" aria-expanded={!submenu}>＋</button>
            </div>
          </div>
        </div>
      </div>))
      const measure = () => {
        const menu = document.querySelector('[data-dsh-work-menu-side]')
        const side = menu?.dataset.dshWorkMenuSide
        const bounds = menu?.getBoundingClientRect()
        const button = document.querySelector('.uV2eYG_add').getBoundingClientRect()
        const gap = !bounds ? null : side === 'bottom' ? bounds.top - button.bottom : button.top - bounds.bottom
        return { side, gap: Math.round(gap ?? -1), fits: bounds?.top >= 0 && bounds?.bottom <= innerHeight,
          width: document.querySelector('[data-composer-card]').getBoundingClientRect().width }
      }
      render(420)
      await settle()
      const below = measure()
      render(420, true)
      await settle()
      const submenu = measure()
      render(innerHeight - 126)
      await settle()
      return { below, submenu, above: measure() }
    }
    window.checkComposerTemplates = async () => {
      document.body.dataset.dshWorkspaceScene = 'chat'
      const [office, ppt] = ${JSON.stringify([office, ppt])}.map(source => {
        let plugin
        window.__ModuleLoader__ = { load({ factory }) {
          const modules = { react, 'react/jsx-runtime': react_jsx_runtime, '@deepseek-ai/dsh-client-ui-primitives': _deepseek_ai_dsh_client_ui_primitives }
          plugin = factory(name => modules[name])
        } }
        new Function(source)()
        return plugin
      })
      const results = []
      for (const format of ['word', 'excel', 'ppt']) {
        const image = 'data:image/svg+xml,%3Csvg%20xmlns=%22http://www.w3.org/2000/svg%22/%3E'
        const template = { id: 'example', name: 'Example', title: 'Example', mode: format, pageAspectRatios: [0.707],
          previewImages: [image], thumbnail: image,
          palette: { background: 'ffffff', surface: 'fafafa', text: '222222', muted: '777777', accent: '4488cc', secondary: 'dddddd' } }
        const disposers = []
        let Accessory, props
        const plugin = format === 'ppt' ? ppt : office
        plugin.apply({
          get: () => ({ rpc: { async call() { return { ok: true, value: { templates: [template] } } } } }),
          effect: run => disposers.push(run()),
          on() {},
          locale: { register() {} },
          slots: { inject: (_name, run) => run(), register(meta, component) {
            if (meta.name !== 'conversation.input.accessory') return
            Accessory = component
            props = { ...meta.inject(), session: { blank: true }, t: key => key }
          } }
        })
        const render = multiline => flushSync(() => root.render(<div id="dsh-panel-work">
          <div className="uV2eYG_card" style={{ width: 480 }}>
            <div className="uV2eYG_promptRow">
              <ChatComposerLoader running={false} />
              <div className="uV2eYG_accessory"><div data-slot=""><Accessory {...props} /></div></div>
              <div className="uV2eYG_scroll"><div className="uV2eYG_grow">
                <div className="uV2eYG_input" contentEditable>{multiline ? <><p>First line</p><p>Second line</p></> : null}</div>
                {!multiline && <div className="uV2eYG_placeholder">Describe what to build</div>}
              </div></div>
            </div>
            <div className="uV2eYG_row">
              <button className="uV2eYG_add">＋</button><button className="uV2eYG_primary">↑</button>
            </div>
          </div>
        </div>))
        const bounds = selector => document.querySelector(selector).getBoundingClientRect()
        const height = () => bounds('.uV2eYG_promptRow').height
        const center = selector => { const rect = bounds(selector); return rect.top + rect.height / 2 }
        render(false)
        await settle()
        const before = height()
        if (format === 'ppt') {
          props.mode.update(undefined, state => ({ ...state, activeMode: 'ppt', templates: [template], selectedId: template.id }))
        } else {
          await props.store.mutate(undefined, 'mode', { mode: format })
          await props.store.mutate(undefined, 'select', { templateId: template.id })
        }
        await settle()
        const selected = height()
        const aligned = ['.uV2eYG_placeholder', '.uV2eYG_add', '.uV2eYG_primary']
          .every(selector => Math.abs(center(selector) - center('.uV2eYG_promptRow')) < 1)
        const remove = document.querySelector('.dsh-template-thumb button:last-child')
        remove.focus()
        await settle()
        const removeBounds = remove.getBoundingClientRect()
        const canRemove = remove.contains(document.elementFromPoint(removeBounds.x + removeBounds.width / 2, removeBounds.y + removeBounds.height / 2))
        render(true)
        await settle()
        const expanded = height()
        remove.click()
        await settle()
        const cleared = !document.querySelector('.dsh-template-thumb')
        const expandedClear = height()
        render(false)
        await settle()
        results.push({ format, before, selected, aligned, canRemove, cleared, after: height(), expanded, expandedClear })
        flushSync(() => root.render(null))
        disposers.forEach(dispose => dispose?.())
      }
      delete window.__ModuleLoader__
      return results
    }
    window.checkComposerAttachments = async () => {
      let Attachments
      window.__ModuleLoader__ = { load({ factory }) {
        const modules = {
          react, 'react/jsx-runtime': react_jsx_runtime, 'react-dom': { createPortal },
          '@deepseek-ai/dsh-client-ui-primitives': {
            ImageLightbox, IconCloseFillRegular: () => null, IconChevronLeftOutlineRegular: () => null,
            IconChevronRightOutlineRegular: () => null, fileExtension: () => 'TXT', fileSizeText: () => '1 B'
          }
        }
        factory(name => modules[name]).apply({ slots: {
          registerFactory() {},
          inject(name, register) { if (name === 'conversation.input.attachments') register() },
          register(_meta, component) { Attachments = component }
        } })
      } }
      ${attachment}
      delete window.__ModuleLoader__
      const image = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96"><rect width="96" height="96"/></svg>')
      const photo = { kind: 'image', id: 'photo', file: new File([''], 'photo.png'), previewUrl: image }
      const file = { kind: 'file', id: 'file', file: new File(['x'], 'notes.txt') }
      function Composer({ pending, width }) {
        const [attachments, setAttachments] = useState(pending)
        return <div id="dsh-panel-work">
          <div className="uV2eYG_card" data-composer-card="" style={{ width }}>
            <div data-slot="conversation.input.attachments" style={{ display: 'contents' }}>
              <Attachments attachments={attachments} canAcceptDrop={false} uploads={{}}
                onAddFiles={() => {}} onRemoveAttachment={id => setAttachments(items => items.filter(item => item.id !== id))}
                onRetryFile={() => {}} t={key => key} />
            </div>
            <div className="uV2eYG_promptRow"><div className="uV2eYG_scroll" /></div>
          </div>
        </div>
      }
      const render = async (pending, width = 480, scene = 'chat') => {
        flushSync(() => root.render(null))
        document.body.dataset.dshWorkspaceScene = scene
        flushSync(() => root.render(<Composer pending={pending} width={width} />))
        await settle()
      }
      const bounds = selector => document.querySelector(selector).getBoundingClientRect()
      const thumbnailSelector = 'button[title="image.openOriginal"]'
      const promptBounds = () => bounds('.uV2eYG_promptRow')
      const thumbnail = () => {
        const { width, height, bottom } = bounds(thumbnailSelector)
        return { width, height, gap: promptBounds().top - bottom }
      }
      const fileBounds = () => {
        const { width, height, bottom } = bounds('[title="notes.txt"]')
        return { width, height, gap: promptBounds().top - bottom }
      }
      await render([photo])
      const single = thumbnail()
      const opener = document.querySelector(thumbnailSelector)
      opener.focus()
      opener.click()
      await settle()
      const preview = document.querySelector('[role=dialog] img')?.getAttribute('src') === image
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
      await settle()
      const focusRestored = !document.querySelector('[role=dialog]') && document.activeElement === opener
      document.querySelector('button[aria-label="image.remove"]').click()
      await settle()
      const cleared = !document.querySelector('[aria-label="attachment.pending"]') && promptBounds().height === 52

      document.body.setAttribute('data-ds-dark-theme', '')
      await render([photo, file], 330)
      const mixed = { image: thumbnail(), file: fileBounds() }
      await render([file])
      const fileOnly = fileBounds()
      document.body.removeAttribute('data-ds-dark-theme')
      await render([photo], 480, 'classic')
      const classicWidth = thumbnail().width
      await render(Array.from({ length: 6 }, (_, index) => ({ ...photo, id: String(index) })), 210)
      const rail = document.querySelector('[aria-label="attachment.pending"]')
      const overflow = document.querySelector('[aria-label="attachment.scrollRight"]') !== null
      rail.dispatchEvent(new WheelEvent('wheel', { deltaY: 60, cancelable: true }))
      await settle()
      return { single, preview, focusRestored, cleared, mixed, fileOnly, classicWidth, overflow, scrolled: rail.scrollLeft > 0 }
    }
  ` }, bundle: true, outfile: join(temporary, 'renderer.js'), alias: { '@': workspace },
    loader: { '.css': 'local-css' }, define: { 'process.env.NODE_ENV': '"production"' } })
  await writeFile(join(temporary, 'index.html'), `<!doctype html><html data-platform="win32"><head><link rel="stylesheet" href="renderer.css"><style>
    html,body,#root{margin:0;width:100%;height:100%;font-family:sans-serif}
    :root{--dsw-alias-label-primary:#202020;--dsw-specific-menu:#fafafa;--dsw-menu-surface-fill:#fafafa;--dsw-alias-border-l1:#ddd;--dsw-radius-lg:14px;--dsw-radius-md:8px}
    body[data-ds-dark-theme]{--dsw-alias-label-primary:#eee;--dsw-menu-surface-fill:#292929;--dsw-specific-menu:#292929;background:#222;color:#eee}
    .work{position:absolute;inset:40px 0 0 220px;display:flex;flex-direction:column;overflow:hidden}
    header{height:90px;flex:none;display:grid;place-items:center}
    .scroller{flex:1;min-height:0;display:flex;flex-direction:column;overflow-y:auto;padding:0 24px}
    .hero{justify-content:center}.history{height:1000px;flex:none}.seat{flex:none}.active .seat{position:sticky;bottom:0}
    .card{position:relative;background:var(--dsw-specific-menu);border:1px solid #ccc;border-radius:16px;padding:12px}
    .anchor{position:absolute;height:0;inset:0 0 auto}.card textarea{box-sizing:border-box;width:100%;height:78px;font-size:var(--fixture-font)}
    #add{display:block;width:30px;height:30px;margin-top:8px}
    [data-trigger-menu] [role=option]{font-size:var(--fixture-font);line-height:1.55}
    ${JSON.parse(cornerShape)}
    ${inputBarStyles}
    .submenu-anchor{position:absolute;bottom:70px;inset-inline:28px;height:0}
  </style><link rel="stylesheet" href="workspace.css"><link rel="stylesheet" href="workspace-chrome.css"><link rel="stylesheet" href="work-conversation.css">
  </head><body><div id="root"></div><script src="renderer.js"></script></body></html>`)
  const entry = join(temporary, 'main.cjs')
  await writeFile(entry, `
    const assert = require('node:assert/strict')
    const { writeFileSync } = require('node:fs')
    const { app, BrowserWindow } = require('electron')
    app.setPath('userData', ${JSON.stringify(join(temporary, 'profile'))})
    app.whenReady().then(async () => {
      const window = new BrowserWindow({ show: false, width: 1280, height: 900,
        webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false, backgroundThrottling: false } })
      window.webContents.on('console-message', event => console.log('renderer: ' + event.message))
      await window.loadFile(${JSON.stringify(join(temporary, 'index.html'))})
      const results = []
      for (const zoom of [1, 1.25, 1.5, 2]) for (const phase of ['hero', 'active']) for (const font of [13, 18, 24]) for (const theme of ['light', 'dark']) {
        window.setSize(1280, 900)
        window.webContents.setZoomFactor(zoom)
        const scenario = { zoom, phase, font, theme }
        const result = await window.webContents.executeJavaScript('window.setup(' + JSON.stringify(scenario) + ')')
        window.setSize(1100, 720)
        const resized = await window.webContents.executeJavaScript('window.resizeCheck()')
        const grown = await window.webContents.executeJavaScript('window.growCheck()')
        results.push({ ...scenario, ...result, resized, grown })
        if (zoom === 1.5 && phase === 'hero' && font === 18 && theme === 'light') {
          writeFileSync(${JSON.stringify(join(evidence, 'menu.png'))}, (await window.webContents.capturePage()).toPNG())
        }
      }
      writeFileSync(${JSON.stringify(join(evidence, 'results.json'))}, JSON.stringify({ platform: process.platform, results }, null, 2))
      const failures = results.filter(r => r.fontSize !== r.font || !r.fits || !r.firstVisible || !r.lastVisible || !r.keyboardLast || !r.keyboardFirst || !r.resized.fits || !r.grown.fits || !r.grown.firstVisible || !r.grown.lastVisible || r.picked !== 0 || r.draft !== 'Preserved draft')
      console.log(JSON.stringify({ platform: process.platform, scenarios: results.length, failures: failures.length, example: failures[0] }))
      assert.equal(failures.length, 0, 'Menu and every scroll destination fit the actual clipping boundary')
      window.setSize(1280, 900)
      window.webContents.setZoomFactor(1)
      const typography = await window.webContents.executeJavaScript('window.checkWorkMenuTypography()')
      assert.deepEqual(typography, {
        nameFont: '13px', nameWeight: '400', descriptionFont: '12px', descriptionWeight: '400',
        aliasFont: '12px', aliasWeight: '400', sectionFont: '13px', sectionWeight: '400', iconSize: '16px'
      }, 'The rendered command text matches the web menu typography')
      console.log(JSON.stringify({ typography }))
      const composerLight = await window.webContents.executeJavaScript('window.checkComposerLight()')
      assert.deepEqual(composerLight, [[1, false], [2, true], [8, true], [9, true], [24, false]].map(([lines, running]) => {
        const height = 24 * Math.min(lines, 8) + 28 + (lines > 1 ? 40 : 0)
        return { lines, running, width: 480, height, controlsAtBottom: true, fullWidthEditor: lines > 1, scrolled: lines > 8, lastLineVisible: true,
          radius: '24px', shape: 'round', clipShape: 'round', clipOverflow: 'hidden', clipHeight: height, strokeRadius: 24 }
      }), 'Drafts grow through eight lines and then scroll, with a fixed radius and controls anchored to the bottom')
      const workAnchor = await window.webContents.executeJavaScript('window.checkWorkMenuAnchor()')
      assert.deepEqual(workAnchor, {
        below: { side: 'bottom', gap: 8, fits: true, width: 640 },
        submenu: { side: 'bottom', gap: 8, fits: true, width: 640 },
        above: { side: 'top', gap: 8, fits: true, width: 640 }
      }, 'The active composer fills the text column and its menus stay next to the add button')
      const templates = await window.webContents.executeJavaScript('window.checkComposerTemplates()')
      assert.deepEqual(templates, ['word', 'excel', 'ppt'].map(format => ({
        format, before: 52, selected: 52, aligned: true, canRemove: true, cleared: true, after: 52, expanded: 116, expandedClear: 116
      })), 'Template selection preserves composer sizing for both single-line and multiline drafts')
      const workspace = await window.webContents.executeJavaScript('window.checkWorkspaceMenus()')
      assert.deepEqual(workspace, { menuWidth: 361, radius: '16px', animation: 'dsh-workspace-popup-enter',
        material: 'none', focused: true, searchShape: 'round', rowFont: '13px', labelFont: '13px', labelWeight: '400', detailFont: '12px', detailWeight: '400',
        radioShapes: ['round', 'round', 'round'], radioSize: 14, markerTop: 5, markerLeft: 5 })
      const attachments = await window.webContents.executeJavaScript('window.checkComposerAttachments()')
      const thumbnail = { width: 48, height: 48, gap: 6 }
      assert.deepEqual(attachments, {
        single: thumbnail, preview: true, focusRestored: true, cleared: true,
        mixed: { image: thumbnail, file: { width: 240, height: 64, gap: 6 } },
        fileOnly: { width: 240, height: 64, gap: 0 },
        classicWidth: 64, overflow: true, scrolled: true
      }, 'Work thumbnails are compact and separated from the composer while preserving native attachment actions')
      window.destroy(); app.exit(0)
    }).catch(error => { console.error(error); app.exit(1) })
  `)
  const environment = { ...process.env }
  delete environment.ELECTRON_RUN_AS_NODE
  const child = spawn(createRequire(import.meta.url)('electron'), [entry], { env: environment, stdio: 'inherit', signal: AbortSignal.timeout(120_000) })
  const code = await new Promise((resolve, reject) => { child.once('error', reject); child.once('close', resolve) })
  assert.equal(code, 0, 'Native composer menu verification failed')
} finally {
  await rm(temporary, { recursive: true, force: true })
}
