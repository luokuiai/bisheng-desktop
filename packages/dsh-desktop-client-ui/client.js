window.__ModuleLoader__.load({
  id: 'dsh-desktop-client-ui',
  factory: (require) => {
    const module = { exports: {} }
    const exports = module.exports
    Object.defineProperty(exports, Symbol.toStringTag, { value: 'Module' })

    const React = require('react')
    const { Menu, MenuItemButton, Modal, Button, Tooltip, ReferenceIconRegular, IconPanelLeftOutlineRegular, IconNewChatOutlineRegular, IconSearchOutlineRegular, IconUsersOutlineRegular, IconChevronLeftOutlineRegular } = require('@deepseek-ai/dsh-client-ui-primitives/client')

    // Small presentation-only primitives shared by PPT and native Office templates.
    // Callers own file import, persistence, translations and template state.
    const templateElement = React.createElement
    function TemplateIcon({ name }) {
      const paths = name === 'create' ? ['m4 20 11-11 3 3L7 23z', 'm14 10 3 3', 'M6 3v4M4 5h4M18 2v4M16 4h4M21 8v4M19 10h4']
        : name === 'edit' ? ['m15 4 5 5', 'M4 20l4-1L20 7a2.8 2.8 0 0 0-4-4L4 15z']
        : name === 'delete' ? ['M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7M14 10v7'] : ['m6 6 12 12M6 18 18 6']
      return templateElement('svg', { width: name === 'create' ? 28 : 16, height: name === 'create' ? 28 : 16, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.65, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true },
        ...paths.map((d, key) => templateElement('path', { key, d })))
    }
    function TemplateCreateButton({ label, hint, disabled, onClick }) {
      return templateElement('button', { type: 'button', className: 'dsh-template-create', disabled, title: hint, onClick }, templateElement(TemplateIcon, { name: 'create' }), templateElement('span', null, label))
    }
    function TemplateCardActions({ busy, editLabel, deleteLabel, onEdit, onDelete }) {
      return templateElement('div', { className: 'dsh-template-actions' },
        templateElement('button', { type: 'button', disabled: busy, title: editLabel, 'aria-label': editLabel, onClick: onEdit }, templateElement(TemplateIcon, { name: 'edit' })),
        templateElement('button', { type: 'button', disabled: busy, title: deleteLabel, 'aria-label': deleteLabel, onClick: onDelete }, templateElement(TemplateIcon, { name: 'delete' })))
    }
    function TemplateManagementDialog({ deleting, name, description, onNameChange, onDescriptionChange, onSave, onDelete, onRequestDelete, onClose, onCancelDelete, busy, error, t }) {
      const dialog = React.useRef(null), first = React.useRef(null), title = React.useId()
      React.useLayoutEffect(() => {
        const node = dialog.current
        node.showModal(); first.current?.focus()
        return () => { if (node.open) node.close() }
      }, [])
      React.useLayoutEffect(() => { first.current?.focus() }, [deleting])
      const close = () => { if (!busy) onClose() }
      const button = (label, onClick, props = {}) => templateElement('button', { type: 'button', disabled: busy, onClick, ...props }, label)
      return templateElement('dialog', { ref: dialog, className: 'dsh-template-dialog', 'aria-modal': true, 'aria-labelledby': title,
        onCancel: event => { event.preventDefault(); close() },
        onClick: event => {
          if (event.target !== event.currentTarget) return
          const rect = event.currentTarget.getBoundingClientRect()
          if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) close()
        },
        onKeyDown: event => {
          if (event.key !== 'Tab') return
          const fields = [...event.currentTarget.querySelectorAll('button:not(:disabled),input:not(:disabled),textarea:not(:disabled)')]
          const first = fields[0], last = fields.at(-1)
          if (!first) { event.preventDefault(); return }
          if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus() }
          else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus() }
        } },
        templateElement('header', null, templateElement('h2', { id: title }, t(deleting ? 'deleteTitle' : 'editTitle')),
          templateElement('button', { type: 'button', className: 'dsh-template-close', disabled: busy, 'aria-label': t('close'), onClick: close }, templateElement(TemplateIcon, { name: 'close' }))),
        deleting ? templateElement('div', { className: 'dsh-template-fields' },
          templateElement('p', { className: 'dsh-template-delete-copy' },
            templateElement('bdi', null, name), templateElement('br'), t('deleteHint')),
          error ? templateElement('div', { role: 'alert', className: 'dsh-template-error' }, error) : null,
          templateElement('footer', null, button(t('cancel'), onCancelDelete ?? close, { ref: first }), button(t(busy ? 'processing' : 'confirmDelete'), onDelete)))
        : templateElement('form', { 'aria-busy': busy, onSubmit: event => { event.preventDefault(); if (!busy && name.trim()) onSave() } },
          templateElement('label', null, t('name'), templateElement('input', { ref: first, value: name, maxLength: 80, required: true, disabled: busy, autoComplete: 'off', onChange: event => onNameChange(event.target.value) })),
          templateElement('label', null, t('description'), templateElement('textarea', { value: description, maxLength: 1000, disabled: busy, placeholder: t('descriptionPlaceholder'), onChange: event => onDescriptionChange(event.target.value) })),
          error ? templateElement('div', { role: 'alert', className: 'dsh-template-error' }, error) : null,
          templateElement('footer', null, button(t('delete'), onRequestDelete), templateElement('button', { type: 'submit', disabled: busy || !name.trim() }, t(busy ? 'processing' : 'update')))))
    }
    const templateControlsCss = `
.dsh-template-create{box-sizing:border-box;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:12px;aspect-ratio:16/9;width:100%;padding:20px;border:2px solid transparent;border-radius:14px;background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-secondary);font:inherit;font-size:13px;cursor:pointer;transition:background .15s,color .15s}
.dsh-template-create:hover{background:color-mix(in srgb,var(--dsw-alias-label-primary) 10%,var(--dsw-alias-bg-base));color:var(--dsw-alias-label-primary)}
.dsh-template-create:disabled{opacity:.55;cursor:default}
.dsh-template-actions{position:absolute;top:8px;right:8px;display:flex;gap:4px;z-index:2;opacity:0;pointer-events:none;transition:opacity .12s}
[data-template-card]:hover .dsh-template-actions,[data-template-card]:focus-within .dsh-template-actions{opacity:1;pointer-events:auto}
.dsh-template-actions button{display:grid;place-items:center;width:28px;height:28px;padding:0;border:1px solid color-mix(in srgb,var(--dsw-alias-label-primary-foreground) 15%,transparent);border-radius:7px;background:color-mix(in srgb,var(--dsw-alias-label-primary) 80%,transparent);color:var(--dsw-alias-label-primary-foreground);cursor:pointer;backdrop-filter:blur(8px)}
.dsh-template-actions button:hover{background:var(--dsw-alias-label-primary)}.dsh-template-actions button:disabled{opacity:.5;cursor:default}
.dsh-template-dialog{box-sizing:border-box;width:min(560px,calc(100vw - 40px));max-height:calc(100dvh - 48px);margin:auto;padding:26px;border:1px solid var(--dsw-alias-border-l2-darkmode-thin);border-radius:20px;background:var(--dsw-alias-bg-base);color:var(--dsw-alias-label-primary);font:inherit;box-shadow:0 24px 80px color-mix(in srgb,var(--dsw-alias-label-primary) 20%,transparent);overflow-y:auto;overscroll-behavior:contain}
.dsh-template-dialog::backdrop{background:color-mix(in srgb,var(--dsw-alias-label-primary) 50%,transparent)}
.dsh-template-dialog header{display:flex;align-items:center;justify-content:space-between;gap:16px;margin-bottom:26px}.dsh-template-dialog h2{margin:0;font-size:18px;line-height:26px;font-weight:600}
.dsh-template-dialog .dsh-template-close{display:grid;place-items:center;flex:none;width:28px;height:28px;padding:0;border:0;border-radius:7px;background:transparent;color:var(--dsw-alias-label-secondary);cursor:pointer}
.dsh-template-dialog form,.dsh-template-fields{display:grid;gap:22px}.dsh-template-dialog label{display:grid;gap:9px;color:var(--dsw-alias-label-secondary);font-size:14px;line-height:20px}
.dsh-template-dialog input,.dsh-template-dialog textarea{box-sizing:border-box;width:100%;margin:0;padding:12px 14px;border:1px solid transparent;border-radius:12px;background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-primary);font:inherit;font-size:14px;line-height:21px}.dsh-template-dialog textarea{min-height:112px;resize:vertical;max-height:260px}.dsh-template-dialog input::placeholder,.dsh-template-dialog textarea::placeholder{color:var(--dsw-alias-label-tertiary)}
.dsh-template-dialog footer{display:flex;align-items:center;justify-content:flex-end;gap:10px;margin-top:4px}.dsh-template-dialog footer button{min-height:38px;padding:8px 16px;border:1px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-base);color:var(--dsw-alias-label-primary);border-radius:10px;font:inherit;font-size:14px;line-height:20px;cursor:pointer;transition:transform 120ms cubic-bezier(.23,1,.32,1)}
.dsh-template-dialog :disabled{cursor:default;opacity:.55}.dsh-template-delete-copy{margin:0 0 26px;color:var(--dsw-alias-label-secondary);font-size:14px;line-height:1.65;overflow-wrap:anywhere}.dsh-template-error{margin:0;padding:10px 12px;border-radius:10px;background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-primary);font-size:13px;white-space:pre-wrap;overflow-wrap:anywhere}
.dsh-template-create:focus-visible,.dsh-template-actions button:focus-visible,.dsh-template-dialog :is(button,input,textarea):focus-visible{outline:2px solid var(--dsw-alias-state-business-primary);outline-offset:2px}
@media(hover:none){.dsh-template-actions{opacity:1;pointer-events:auto}}@media(hover:hover) and (pointer:fine){.dsh-template-dialog button:hover:not(:disabled){filter:brightness(.94)}.dsh-template-dialog .dsh-template-close:hover{background:var(--dsw-alias-interactive-bg-hover)}}@media(prefers-reduced-motion:reduce){.dsh-template-create,.dsh-template-actions,.dsh-template-dialog footer button{transition:none}}
`
    const TemplateLibraryControls = { CreateButton: TemplateCreateButton, CardActions: TemplateCardActions, ManagementDialog: TemplateManagementDialog }

    // Tight bounds of the mark inside its 1000x1000 source artwork.
    // luokui-ui:list-section:start
    /** A host can inject its own React runtime (including classic script loaders). */
    function createListSection(h) {
        return function ListSection({ heading, headingClassName, before, after, children, ...props }) {
            return h('section', props, heading == null ? null : h('div', { className: headingClassName }, heading), before, children, after);
        };
    }
    // luokui-ui:list-section:end
    const ListSection = createListSection(React.createElement)


    function BishengMark(props = {}) {
      const { size = 17, dark = false, ...imageProps } = props
      return React.createElement(
        'img',
        {
          width: size,
          height: size,
          src: dark ? '/dsh-desktop-logo-dark.png' : '/dsh-desktop-logo-light.png',
          alt: '',
          'aria-hidden': 'true',
          ...imageProps
        }
      )
    }

    function DesktopBrandMark({ themeStore }) {
      const dark = React.useSyncExternalStore(themeStore.subscribe, themeStore.snapshot) === 'dark'
      return BishengMark({ size: 17, dark })
    }

    function DesktopBrandName() {
      return null
    }

    function ConversationBrandMark({ navigation, themeStore, ...props }) {
      const dark = React.useSyncExternalStore(themeStore.subscribe, themeStore.snapshot) === 'dark'
      const state = React.useSyncExternalStore(navigation.subscribe, navigation.snapshot)
      const icon = state.navigation?.branding?.assistantIcon
      const [failedImage, setFailedImage] = React.useState(null)
      if (icon?.enabled === false) return null
      if (icon?.image && failedImage !== icon.image) {
        return React.createElement('img', { width: props.size, height: props.size, className: props.className,
          src: icon.image, alt: '', style: { objectFit: 'contain', flex: 'none' }, referrerPolicy: 'no-referrer',
          onError: () => setFailedImage(icon.image) })
      }
      return BishengMark({ ...props, dark })
    }

    function WorkConversationPart({ component, t, ...props }) {
      const [source, setSource] = React.useState(null)
      const [attempt, setAttempt] = React.useState(0)
      React.useEffect(() => {
        let current = true
        import('/desktop-workspace/work-conversation.js')
          .then(module => { if (current) setSource(module) })
          .catch(() => { if (current) setSource(false) })
        return () => { current = false }
      }, [attempt])
      if (source === false) return React.createElement('button', { type: 'button', onClick: () => setAttempt(value => value + 1) }, t('workspaceRetry'))
      return source && React.createElement(source[component], { ...props, t, React, Menu, createPortal: require('react-dom').createPortal })
    }

    function WorkSpeechAction(props) {
      const onChatPage = React.useSyncExternalStore(props.navigation.subscribe, () => props.navigation.snapshot().workspacePath === '/chat')
      if (!onChatPage || !window.speechSynthesis) return null
      return React.createElement(WorkConversationPart, { ...props, component: 'WorkSpeech' })
    }

    async function bindWorkspaceHost() {
      const runtime = await import('/desktop-workspace/host-runtime.js')
      runtime.bindHost(require)
    }

    let chatControlsRequest
    function useChatControls(enabled) {
      const [controls, setControls] = React.useState(null)
      React.useEffect(() => {
        if (!enabled || controls) return
        let current = true
        chatControlsRequest ??= bindWorkspaceHost().then(() => import('/desktop-workspace/chat-controls.js')).catch(error => {
          chatControlsRequest = undefined
          console.warn('[desktop-workspace] Could not load chat controls', error)
          return null
        })
        chatControlsRequest.then(value => { if (current) setControls(value) })
        return () => { current = false }
      }, [enabled, controls])
      return controls
    }

    function MultiAgentNavigationGlyph() {
      const controls = useChatControls(true)
      return controls?.MultiAgentNavIcon
        ? React.createElement(controls.MultiAgentNavIcon)
        : React.createElement(IconUsersOutlineRegular, { size: 16 })
    }

    function WorkThinkingStatus({ navigation, elapsedLabel, fallback, t, turn }) {
      const inWork = React.useSyncExternalStore(navigation.subscribe, () => navigation.snapshot().workspacePath === '/chat')
      const controls = useChatControls(inWork)
      if (!inWork || !controls) return fallback ?? null
      if (turn && !turn.running) return null
      return React.createElement(controls.ChatThinking, { label: t('workThinking'), elapsedLabel: elapsedLabel ?? turn?.elapsedLabel })
    }

    function WorkComposerDecoration({ navigation, running }) {
      const inWork = React.useSyncExternalStore(navigation.subscribe, () => navigation.snapshot().workspacePath === '/chat')
      const controls = useChatControls(inWork)
      return inWork && controls ? React.createElement(controls.ChatComposerLoader, { running }) : null
    }

    let workModelPickerRequest
    function WorkModelPickerSeat({ navigation, fallback, t, ...props }) {
      const inWork = React.useSyncExternalStore(navigation.subscribe, () => navigation.snapshot().workspacePath === '/chat')
      const [Picker, setPicker] = React.useState(null)
      React.useEffect(() => {
        if (!inWork || Picker) return
        let active = true
        workModelPickerRequest ??= bindWorkspaceHost().then(() => import('/desktop-workspace/work-model-picker.js')).catch(error => {
          workModelPickerRequest = undefined
          console.warn('[desktop-workspace] Could not load the Work model picker', error)
          return null
        })
        void workModelPickerRequest.then(module => { if (active && module) setPicker(() => module.WorkModelPicker) })
        return () => { active = false }
      }, [inWork, Picker])
      if (!inWork || !Array.isArray(props.groups)) return fallback ?? null
      const groups = props.groups.filter(group => !group.id?.startsWith('local-') ||
        !group.models.some(model => model.id === 'default' && model.name === 'CLI default'))
      const hasAgentRoutes = groups.length !== props.groups.length
      if (Picker && (hasAgentRoutes || groups.some(group => group.models.length > 0))) {
        return React.createElement(Picker, {
          ...props, groups, enterpriseModelsLabel: t('workEnterpriseModels'),
          title: t('workModelPickerTitle'), searchActionLabel: t('workModelSearch'), closeSearchLabel: t('workModelSearchClose')
        })
      }
      return hasAgentRoutes ? null : fallback
    }

    function ChatSessionAction({ navigation, wide, fallback, t, shortcutKeys }) {
      const isChat = React.useSyncExternalStore(navigation.subscribe, () => navigation.snapshot().workspacePath === '/chat')
      const controls = useChatControls(isChat)
      if (!isChat) return fallback
      return React.createElement('div', { className: 'dshChatSidebarNew' },
        controls
          ? React.createElement(controls.ChatNewSession, {
              label: typeof fallback?.props?.children === 'string' ? fallback.props.children : t('newSession'),
              ariaLabel: fallback?.props?.['aria-label'] || t('newSession'),
              shortcut: fallback?.props?.['aria-keyshortcuts'],
              shortcutKeys: shortcutKeys ?? fallback?.props?.shortcutKeys,
              onClick: fallback?.props?.onClick ?? (() => navigation.startSession?.())
            })
          : fallback)
    }

    function ChatSidebarSearch({ fallback, t, ...props }) {
      const controls = useChatControls(true)
      return controls ? React.createElement(controls.ChatSearch, {
        ...props, caption: t('quickSearch'),
        triggerIcon: React.createElement(IconSearchOutlineRegular, { size: 16, 'aria-hidden': true })
      }) : fallback
    }

    function ConversationBrandTitle({ navigation, services, t }) {
      const state = React.useSyncExternalStore(navigation.subscribe, navigation.snapshot)
      const showArt = state.workspacePath === '/chat' && state.mode === 'work' && !state.panelOpen && Boolean(services)
      const controls = useChatControls(showArt)
      if (state.workspacePath === '/chat' && services) return React.createElement(WorkConversationPart, {
        component: 'WorkWelcome', services, t, title: state.navigation?.branding?.welcomeMessage,
        HeroAgents: showArt ? controls?.HeroAgents : undefined
      })
      return React.createElement('span', { 'data-dsh-welcome-title': true }, state.navigation?.branding?.welcomeMessage || t('welcomeMessage'))
    }

    const DELETE_SESSION_NS = 'dsh-desktop-delete-session'

    // The shell owns the request: closing a row menu unmounts its occupants.
    function createSessionDeletion(deleteSession) {
      let state = null
      let active = true
      const listeners = new Set()
      const publish = (next) => {
        state = next
        listeners.forEach(listener => listener())
      }
      return {
        subscribe: (listener) => { listeners.add(listener); return () => listeners.delete(listener) },
        getSnapshot: () => state,
        request: (sessionId, displayTitle, context) => {
          if (active && state === null) publish({ sessionId, displayTitle, context, busy: false, error: null })
        },
        close: () => { if (state && state.busy === false) publish(null) },
        confirm: async () => {
          if (state === null || state.busy || active === false) return
          const pending = { ...state, busy: true, error: null }
          publish(pending)
          try {
            await deleteSession(pending.sessionId, pending.context)
            if (active && state === pending) publish(null)
          } catch (reason) {
            if (active && state === pending) {
              publish({ ...pending, busy: false, error: reason instanceof Error ? reason.message : String(reason) })
            }
          }
        },
        reset: () => publish(null),
        dispose: () => { active = false; publish(null); listeners.clear() }
      }
    }

    function DeleteSessionMenuItem({ sessionId, displayTitle, useMenuOpenState, deletion, t }) {
      const [, setMenuOpen] = useMenuOpenState()
      return React.createElement(MenuItemButton, {
        danger: true,
        onSelect: () => {
          setMenuOpen(false)
          // Let Menu restore its trigger focus before Modal captures return focus.
          setTimeout(() => deletion.request(sessionId, displayTitle), 0)
        }
      }, t('menu'))
    }

    function DeleteSessionDialog({ deletion, t }) {
      const request = React.useSyncExternalStore(deletion.subscribe, deletion.getSnapshot)
      return React.createElement(Modal, {
        open: request !== null,
        onClose: deletion.close,
        title: t('title'),
        closeLabel: t('close'),
        description: request ? t('description', { name: request.displayTitle || request.sessionId }) : '',
        footer: request && React.createElement(React.Fragment, null,
          React.createElement(Button, {
            variant: 'outline', disabled: request.busy, onClick: deletion.close,
            'data-modal-autofocus': true
          }, t('cancel')),
          React.createElement(Button, {
            variant: 'primary', disabled: request.busy, onClick: deletion.confirm
          }, t(request.busy ? 'pending' : 'confirm')))
      }, request?.busy && React.createElement('p', { role: 'status' }, t('pending')),
      request && request.error !== null && React.createElement('div', { role: 'alert' },
        React.createElement('p', null, t('failed')),
        React.createElement('p', null, request.error)))
    }

    function OpenSessionFolderMenuItem({ sessionId, useMenuOpenState, openInFinder }) {
      const [, setMenuOpen] = useMenuOpenState()
      if (typeof window.dshDesktop?.openInFinder !== 'function') return null
      const chinese = document.documentElement.lang?.toLowerCase().startsWith('zh')
      const label = chinese ? '在文件管理器中打开' : 'Open in file manager'
      return React.createElement(MenuItemButton, {
        onSelect: () => {
          setMenuOpen(false)
          void Promise.resolve().then(() => openInFinder(sessionId)).catch((reason) => {
            window.alert(reason instanceof Error ? reason.message : String(reason))
          })
        }
      }, label)
    }

    const UNREAD_SESSION_NS = 'dsh-desktop-unread-session'
    function UnreadSessionMenuItem({ sessionId, unread, onUnreadChange, useMenuOpenState, t }) {
      const [, setMenuOpen] = useMenuOpenState()
      return React.createElement(MenuItemButton, {
        onSelect: () => {
          setMenuOpen(false)
          onUnreadChange(sessionId, !unread)
        }
      }, t(unread ? 'markRead' : 'markUnread'))
    }

    const CLOUD_DELETE_NS = 'desktop.cloudChatDelete'
    const CLOUD_DELETE_COPY = {
      zh: { menu: '删除', actions: '会话操作', title: '删除会话', close: '关闭', cancel: '取消', confirm: '删除会话', description: '确定删除“{name}”？会话及其聊天记录将被永久删除。', pending: '正在删除会话…', failed: '删除失败，请重试。' },
      en: { menu: 'Delete', actions: 'Conversation actions', title: 'Delete conversation', close: 'Close', cancel: 'Cancel', confirm: 'Delete conversation', description: 'Permanently delete “{name}” and its chat history?', pending: 'Deleting conversation…', failed: 'Deletion failed. Please try again.' }
    }
    const MODES_NS = 'desktop.chatWork'
    const BOT_SIDEBAR_NS = 'desktop.botSidebar'
    const BOT_SIDEBAR_COPY = {
      zh: { expand: '展开侧栏', collapse: '收起侧栏', create: '新建', search: '搜索' },
      en: { expand: 'Expand sidebar', collapse: 'Collapse sidebar', create: 'New…', search: 'Search' }
    }
    const WORK_CONVERSATION_COPY = {
      zh: {
        workWelcome: '有什么可以帮你？',
        quickSearch: '快速搜索',
        workThinking: '思考中',
        workEnterpriseModels: '企业模型',
        workModelPickerTitle: '模型选择',
        workModelSearch: '搜索',
        workModelSearchClose: '关闭搜索',
        workIntro: '对话使用已配置的模型。历史记录保存在当前工作区。',
        workAsk1: '介绍这个工作台能做什么',
        workAsk2: '用三句话写一份产品更新',
        workAsk3: '给排程应用取五个名字',
        workSelectFolder: '请先选择工作区。',
        workDraft: '请先发送或清空当前草稿。',
        workHistory: '会话历史',
        workOpenHistory: '打开会话历史',
        workCloseHistory: '收起会话历史',
        workRecent: '最近',
        workHistoryEmpty: '你发起的对话会显示在这里。',
        workRename: '重命名',
        workMarkRead: '标为已读',
        workMarkUnread: '标为未读',
        workDelete: '删除对话',
        workExport: '导出对话',
        workExportAll: '导出会话历史',
        workCopy: '复制对话',
        workCopied: '已复制',
        workActions: '更多对话操作',
        workLocal: '当前工作区',
        workRenameTitle: '对话标题',
        workSave: '保存',
        workFailed: '操作失败，请重试。',
        workSpeak: '朗读回复',
        workStopSpeech: '停止朗读',
        workAccount: '账户设置'
      },
      en: {
        workWelcome: 'How can I help?',
        quickSearch: 'Quick search',
        workThinking: 'Thinking',
        workEnterpriseModels: 'Enterprise models',
        workModelPickerTitle: 'Model selection',
        workModelSearch: 'Search',
        workModelSearchClose: 'Close search',
        workIntro: 'Chat with your configured model. History is saved in this workspace.',
        workAsk1: 'What can this workspace do?',
        workAsk2: 'Write a product update in three sentences',
        workAsk3: 'Suggest five names for a scheduling app',
        workSelectFolder: 'Choose a workspace first.',
        workDraft: 'Send or clear your current draft first.',
        workHistory: 'Chat history',
        workOpenHistory: 'Open chat history',
        workCloseHistory: 'Collapse chat history',
        workRecent: 'Recent',
        workHistoryEmpty: 'Your conversations will appear here.',
        workRename: 'Rename',
        workMarkRead: 'Mark as read',
        workMarkUnread: 'Mark as unread',
        workDelete: 'Delete conversation',
        workExport: 'Export conversation',
        workExportAll: 'Export chat history',
        workCopy: 'Copy conversation',
        workCopied: 'Copied',
        workActions: 'More conversation actions',
        workLocal: 'Current workspace',
        workRenameTitle: 'Conversation title',
        workSave: 'Save',
        workFailed: 'Action failed. Try again.',
        workSpeak: 'Read response aloud',
        workStopSpeech: 'Stop reading',
        workAccount: 'Account settings'
      }
    }
    const MODES_COPY = {
      zh: { ...WORK_CONVERSATION_COPY.zh,  workspaceImagePrompt: '请生成图像：{prompt}', workspaceAgentsUnavailable: '请先在插件管理中启用 Bot。', workspaceLoading: '正在打开工作台…', workspaceFailed: '工作台页面加载失败。', workspaceRetry: '重新加载', welcomeMessage: '来一起创造', welcome: '欢迎来到', newConversation: '新建对话', navigation: '导航', moreNavigation: '更多', recent: '对话', projects: '工作区', all: '所有会话', results: '搜索结果', cloud: '云端聊天', local: '本地工作', recentEmpty: '暂无最近会话', recentSearchEmpty: '当前列表没有匹配的会话', chat: '聊天', work: '工作', label: '聊天与工作', loading: '正在连接企业聊天…', error: '企业聊天连接失败，请重试', retry: '重新连接', refresh: '刷新聊天记录', historyLoading: '正在加载聊天记录…', historyError: '加载失败，点击重试', empty: '暂无聊天记录', more: '加载更多', newChat: '新聊天', signIn: '登录企业账号', signInTitle: '登录后使用聊天', signInDescription: '聊天由企业平台提供。登录后，即可使用平台中的模型和对话记录。', continueWork: '继续使用工作', close: '关闭', justNow: '刚刚',
        reorderNavigation: '调整顺序', navigationOrderDescription: '拖动调整顺序，前 5 个显示在侧栏，其余放入“更多”。也可以使用上移、下移按钮。', navigationMoveUp: '上移', navigationMoveDown: '下移', navigationDirect: '侧栏', navigationOverflow: '更多', navigationOrderSave: '保存', navigationOrderCancel: '取消', navigationOrderError: '保存顺序失败，请重试。',
        multiAgentCollaboration: 'Bot', botBack: '返回', botBackToAgent: '返回经典 Agent 界面', hostedAppBack: '返回应用中心', hostedAppBackToSquare: '返回应用广场', hostedFileBack: '返回知识空间', hostedAppLoading: '正在打开应用…', hostedFileLoading: '正在打开文件…', hostedAppError: '应用加载失败。', hostedFileError: '文件加载失败。', hostedAppActionError: '操作失败，请重试。', hostedAppRetry: '重试' },
      en: { ...WORK_CONVERSATION_COPY.en,  workspaceImagePrompt: 'Generate an image: {prompt}', workspaceAgentsUnavailable: 'Enable Bot in Plugins first.', workspaceLoading: 'Opening workspace…', workspaceFailed: 'Could not load the workspace.', workspaceRetry: 'Reload', welcomeMessage: "Let's Create Together", welcome: 'Welcome', newConversation: 'New conversation', navigation: 'Navigation', moreNavigation: 'More', recent: 'Conversations', projects: 'Workspaces', all: 'All conversations', results: 'Search results', cloud: 'Cloud chat', local: 'Local work', recentEmpty: 'No recent conversations', recentSearchEmpty: 'No matches in the current list', chat: 'Chat', work: 'Work', label: 'Chat and Work', loading: 'Connecting to enterprise Chat…', error: 'Could not connect to enterprise Chat. Try again.', retry: 'Reconnect', refresh: 'Refresh Chat history', historyLoading: 'Loading history…', historyError: 'Loading failed. Retry', empty: 'No chats yet', more: 'Load more', newChat: 'New chat', signIn: 'Sign in to your enterprise account', signInTitle: 'Sign in to use Chat', signInDescription: 'Chat is provided by your enterprise platform. Sign in to use its models and conversations.', continueWork: 'Continue in Work', close: 'Close', justNow: 'Now',
        reorderNavigation: 'Reorder navigation', navigationOrderDescription: 'Drag to reorder. The first 5 appear in the sidebar; the rest appear under More. You can also use the Move up and Move down buttons.', navigationMoveUp: 'Move up', navigationMoveDown: 'Move down', navigationDirect: 'Sidebar', navigationOverflow: 'More', navigationOrderSave: 'Save', navigationOrderCancel: 'Cancel', navigationOrderError: 'Could not save the order. Try again.',
        multiAgentCollaboration: 'Bot', botBack: 'Back', botBackToAgent: 'Back to classic Agent', hostedAppBack: 'Back to App Center', hostedAppBackToSquare: 'Back to Discover', hostedFileBack: 'Back to knowledge space', hostedAppLoading: 'Opening app…', hostedFileLoading: 'Opening file…', hostedAppError: 'Could not load the app.', hostedFileError: 'Could not load the file.', hostedAppActionError: 'The action failed. Try again.', hostedAppRetry: 'Retry' }
    }
    /**
     * Host tokens the embedded enterprise document reuses. It cannot read the host's CSS, so the
     * presenter resolves them here and sends plain channels with the presentation.
     */
    const PALETTE_TOKENS = {
      surface: '--dsw-alias-bg-layer-2', raised: '--dsw-alias-bg-layer-3', strong: '--dsw-alias-bg-overlay',
      labelPrimary: '--dsw-alias-label-primary', labelSecondary: '--dsw-alias-label-secondary', labelTertiary: '--dsw-alias-label-tertiary',
      borderBase: '--dsw-alias-border-l2', borderDeep: '--dsw-alias-border-l3', composer: '--dsw-specific-input-major'
    }
    // A token that does not resolve leaves the fallback behind, which is how a missing one is told
    // apart from a real color; the probe never renders, so the sentinel is never seen.
    const PALETTE_FALLBACK = [1, 2, 3]

    function samplePalette(useWorkspaceSurface) {
      if (!document.body) return undefined
      const probe = document.createElement('span')
      probe.setAttribute('aria-hidden', 'true')
      probe.style.cssText = 'position:fixed;left:-9999px;top:0;width:0;height:0;pointer-events:none'
      document.body.appendChild(probe)
      try {
        const read = (token) => {
          probe.style.color = `var(${token}, rgb(1, 2, 3))`
          const channels = (getComputedStyle(probe).color.match(/[\d.]+/g) || []).map(Number)
          if (channels.length < 3 || PALETTE_FALLBACK.every((channel, index) => channel === channels[index])) return undefined
          return channels
        }
        const surface = read(useWorkspaceSurface ? '--dsh-workspace-main-surface' : PALETTE_TOKENS.surface)
        if (!surface) return undefined
        const palette = {}
        for (const [role, token] of Object.entries(PALETTE_TOKENS)) {
          const channels = role === 'surface' ? surface : read(token)
          if (!channels) return undefined
          // Translucent host tokens (borders, hover fills) are flattened over the surface they sit on.
          const alpha = channels.length > 3 ? channels[3] : 1
          palette[role] = channels.slice(0, 3).map((channel, index) => Math.max(0, Math.min(255, Math.round(surface[index] + (channel - surface[index]) * alpha))))
        }
        const mask = read('--dsw-alias-bg-mask-1')
        if (mask) palette.mask = [...mask.slice(0, 3), mask[3] ?? 1]
        return palette
      } catch { return undefined } finally { probe.remove() }
    }

    let sampledPalette
    /**
     * Reuse the sampled palette while the theme and surface stay the same.
     * If the theme styles are still loading, retry on the next presentation.
     */
    function hostPalette(useWorkspaceSurface) {
      const theme = document.body?.hasAttribute('data-ds-dark-theme') ? 'dark' : 'light'
      if (sampledPalette?.theme !== theme || sampledPalette.useWorkspaceSurface !== useWorkspaceSurface) {
        const value = samplePalette(useWorkspaceSurface)
        sampledPalette = value ? { theme, useWorkspaceSurface, value } : undefined
        return value
      }
      return sampledPalette.value
    }

    /** One renderer-owned mode/history controller shared by the content and sidebar slots. */
    async function loadWorkspacePages() {
      await bindWorkspaceHost()
      return import('/desktop-workspace/pages.js')
    }

    function useWorkspaceContentArrival(ref, arrival, ready) {
      React.useLayoutEffect(() => {
        const content = ref.current
        if (!content || !ready || !arrival || arrival.played) return
        arrival.played = true
        if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return
        const clear = () => content.removeAttribute('data-dsh-workspace-arriving')
        const finish = event => {
          if (event.target === content && event.animationName === 'dsh-workspace-content-arrival') clear()
        }
        content.addEventListener('animationend', finish)
        content.addEventListener('animationcancel', finish)
        content.setAttribute('data-dsh-workspace-arriving', '')
        return () => {
          content.removeEventListener('animationend', finish)
          content.removeEventListener('animationcancel', finish)
          clear()
        }
      }, [ref, arrival, ready])
    }

    function WorkspaceView({ navigation, path, arrival, t }) {
      const [result, setResult] = React.useState(null)
      const [attempt, retry] = React.useReducer(number => number + 1, 0)
      const content = React.useRef(null)
      useWorkspaceContentArrival(content, arrival, Boolean(result?.Page))
      React.useEffect(() => {
        let active = true
        setResult(null)
        loadWorkspacePages().then(module => {
          if (!active) return
          navigation.registerPageLocale(module.pagesMessages)
          setResult({ Page: module.WorkspacePages })
        }).catch(error => {
          console.error('[desktop-workspace] Loading pages failed', error)
          if (active) setResult({ failed: true })
        })
        return () => { active = false }
      }, [attempt])
      return React.createElement('section', { ref: content, className: 'dshWorkspacePages', 'data-workspace-path': path },
        result?.Page ? React.createElement(result.Page, { path, navigate: navigation.navigate, host: navigation.host }) :
          React.createElement('div', { role: 'status', className: 'dshWorkspaceLoadState' },
            t(result?.failed ? 'workspaceFailed' : 'workspaceLoading'),
            result?.failed && React.createElement('button', { type: 'button', onClick: retry }, t('workspaceRetry'))))
    }

    const workspacePanels = { '/plugins': 'plugins', '/ai-chat': 'code-workbench-layout', '/ai-image-generation': 'copylee-image-gen.paintings', '/project-board': 'super-kanban' }
    const workspacePanelRoutes = new Map(Object.entries(workspacePanels).map(([path, id]) => [id, path]))
    const workspacePanelPath = id => workspacePanelRoutes.get(id) ?? '/panel/' + encodeURIComponent(id)
    const workspaceRemoteIds = new Set(['knowledge', 'channel', 'apps', 'capabilities', 'skills', 'square'])
    const remoteModuleAliases = { capabilities: 'skills', skills: 'capabilities' }
    const workspaceDestinations = new Set(['chat', 'plugins', 'knowledge', 'channel', 'apps', 'capabilities', 'skills', 'square', 'lab', 'components', 'charts', 'icons', 'templates', 'admin', 'model', 'harness'])
    function createChatNavigation(ctx) {
      let value = { mode: 'work', connected: false, phase: 'idle', epoch: undefined, items: [], page: 0, hasMore: false, historyPhase: 'idle', settingsOpen: false, signInPromptOpen: false, approvalsOpen: false, accountDialogOpen: false, settingsSurface: undefined, pageId: undefined, remotePageId: undefined, navigation: undefined, workLanding: false, nativeWork: true, panelOpen: false, activePanelId: null }
      const enabled = typeof document !== 'undefined' && Boolean(document.querySelector?.('link[href="/desktop-workspace/workspace.css"]'))
      const trail = []
      value.workspacePath = enabled ? '/chat' : undefined
      value.workspaceEntries = []
      const listeners = new Set()
      let active = false, revision = 0, historyRequest = 0, historyDirty = false
      let pendingRemoteId
      let resumeChatAfterSignIn = false
      const publish = (patch) => {
        const keys = Object.keys(patch)
        if (keys.length === 0 || keys.every(key => Object.is(value[key], patch[key]))) return
        const next = { ...value, ...patch }
        const routeChanged = next.mode !== value.mode || next.workspacePath !== value.workspacePath ||
          next.remotePageId !== value.remotePageId || next.pageId !== value.pageId ||
          next.panelOpen !== value.panelOpen || next.activePanelId !== value.activePanelId ||
          next.conversationId !== value.conversationId || next.settingsOpen !== value.settingsOpen ||
          next.signInPromptOpen !== value.signInPromptOpen || next.approvalsOpen !== value.approvalsOpen ||
          next.accountDialogOpen !== value.accountDialogOpen ||
          next.settingsSurface?.token !== value.settingsSurface?.token ||
          next.hostedApp?.slug !== value.hostedApp?.slug
        // Non-modal overlays are portaled to body and outlive the panel they
        // belong to. Close them before a route or workspace switch hides the
        // trigger, including switches driven by native menus or the embedded view.
        if (routeChanged && typeof window !== 'undefined') {
          window.dispatchEvent(new CustomEvent('luokui:close-transient-overlays', { detail: { source: 'desktop-navigation' } }))
        }
        value = next
        listeners.forEach(fn => fn())
      }
      const currentWorkSession = list => Object.values(list.byId).find(row => (row.retainedBy.mainView ?? 0) > 0)
      const isBlankWorkSession = (current, live) => live
        ? live.blank && live.pendingSubmissions.length === 0 && !live.running && !live.awaitingFirstTurn
        : current?.blank === true
      const hasPanel = id => ctx.slots.entries('main').some(entry => entry.options.key === id)
      const currentBot = () => readBotReturn(createBotNavigation(ctx.slots).snapshot())
      let panelSource, iconRenderer, selectWorkspacePanel, botAction
      function WorkspacePanelIcon({ id }) {
        return iconRenderer?.(id) ?? React.createElement(NavigationIcon, { id: 'apps' })
      }
      const openWorkspacePanel = id => {
        if (!panelSource?.some(panel => panel.id === id) || !hasPanel(id)) return
        routeRevision++
        resumeChatAfterSignIn = false
        leaveBot()
        publish({ workspacePath: workspacePanelPath(id), workspaceNative: true, mode: 'work', pageId: undefined, remotePageId: undefined, signInPromptOpen: false })
        selectWorkspacePanel(id)
      }
      const syncWorkspaceEntries = () => {
        const panels = new Set(ctx.slots.entries('main').map(entry => entry.options.key))
        const menu = (panelSource ?? []).filter(({ id }) => panels.has(id))
        const entries = menu.map(({ id, label }) => ({
          id: `panel:${id}`, kind: 'panel', panelId: id, label,
          route: workspacePanelPath(id),
          glyph: React.createElement(WorkspacePanelIcon, { id }),
          open: () => openWorkspacePanel(id)
        }))
        if (botAction) entries.unshift({
          id: BOT_RETURN_ID, kind: 'local', route: '/multi-agent-chat',
          label: ctx.locale.bind(MODES_NS)('multiAgentCollaboration'),
          renderGlyph: visible => visible ? React.createElement(MultiAgentNavigationGlyph) : null,
          open: () => currentBot()?.open()
        })
        if (entries.length === value.workspaceEntries.length && entries.every((entry, index) =>
          entry.id === value.workspaceEntries[index].id && entry.label === value.workspaceEntries[index].label)) return
        publish({ workspaceEntries: entries })
      }
      const setWorkspacePanelSource = (panels, renderPanelIcon, selectPanel) => {
        if (!enabled || !panels || !renderPanelIcon || !selectPanel) return
        iconRenderer = renderPanelIcon
        selectWorkspacePanel = selectPanel
        if (panelSource === panels) return
        panelSource = panels
        syncWorkspaceEntries()
      }
      let workbenches, routeRevision = 0
      const isNativeBot = () => value.workspaceNative && value.workspacePath === '/multi-agent-chat'
      const leaveBot = () => {
        if (isNativeBot()) currentBot()?.back()
      }
      const closePanel = () => {
        if (ctx.layout.panelInfo.getSnapshot().activePanelId !== null) ctx.layout.selectPanel(null)
      }
      const openDesktop = () => {
        routeRevision++
        resumeChatAfterSignIn = false
        leaveBot()
        closePanel()
        publish({ workspacePath: undefined, workspaceNative: false, mode: 'work', pageId: undefined, remotePageId: undefined })
      }
      const showEnterprisePage = id => {
        // The current Apps document is already behind its hosted child.
        if (value.hostedApp && id === 'apps' && /^\/apps\/?$/u.test(value.path ?? '')) {
          return window.dshEnterpriseChat.closeHostedApp()
        }
        return window.dshEnterpriseChat.openPage(id)
      }
      /**
       * Open an enterprise module inside the workspace chrome. Unlike the
       * legacy chat-mode page switch, `workspacePath` stays set so the flat
       * menu and toolbar remain mounted while the native view fills the
       * content seat.
       */
      const openRemoteModule = async (id) => {
        if (!workspaceRemoteIds.has(id)) return
        resumeChatAfterSignIn = false
        if (!value.connected) { publish({ signInPromptOpen: true }); return }
        const authorized = value.navigation?.entries.find(entry => entry.id === id || entry.id === remoteModuleAliases[id])
        // A missing report means the enterprise document has not loaded yet.
        // Show the scene so the host can connect and finish on `applyState`.
        if (value.navigation !== undefined && !authorized) return
        const moduleId = authorized?.id ?? id
        const request = ++routeRevision
        leaveBot()
        ctx.layout.selectPanel(null)
        publish({
          mode: 'chat', workspacePath: '/' + moduleId, workspaceNative: false,
          pageId: moduleId, remotePageId: moduleId, signInPromptOpen: false
        })
        if (!authorized) { pendingRemoteId = id; return }
        pendingRemoteId = undefined
        const epoch = value.epoch
        try {
          await showEnterprisePage(moduleId)
        } catch {
          if (!active || request !== routeRevision || epoch !== value.epoch || value.remotePageId !== moduleId) return
          publish({ workspacePath: '/chat', mode: 'work', remotePageId: undefined, pageId: undefined })
          void readHostState()
        }
      }
      const navigate = (path, remember = true, afterOpen) => {
        if (typeof path !== 'string' || !path.startsWith('/') || path.startsWith('//')) return
        const url = new URL(path, 'https://workspace.invalid')
        if (url.origin !== 'https://workspace.invalid') return
        const target = url.pathname === '/' ? '/chat' : url.pathname
        if (target === '/settings') return host.openCapability('settings')
        if (target === '/ai-profile') return host.openCapability('usage')
        if (!workspaceDestinations.has(target.split('/')[1])) return
        if (workspaceRemoteIds.has(target.slice(1))) return openRemoteModule(target.slice(1))
        const request = ++routeRevision
        const preview = url.searchParams.get('preview') === '1'
        resumeChatAfterSignIn = false
        const panel = !preview && workspacePanels[target]
        const nativePanel = Boolean(panel && hasPanel(panel))
        const workspacePath = nativePanel || target === '/chat' ? target : path
        const previous = value.workspacePath
        if (remember && previous && previous !== workspacePath && workspaceDestinations.has(previous.split(/[/?#]/u, 2)[1])) {
          trail.push(previous)
        }
        leaveBot()
        ctx.layout.selectPanel(nativePanel ? panel : null)
        publish({ workspacePath, workspaceNative: nativePanel, mode: 'work', pageId: undefined, remotePageId: undefined, signInPromptOpen: false })
        if (target === '/chat' && workbenches && !value.nativeWork) {
          const leaving = workbenches.leave()
          // Workbench persistence may fail. Keep the original workspace available for retry.
          return leaving.then(() => {
            if (active && request === routeRevision && value.workspacePath === workspacePath) return afterOpen?.()
          }, error => {
            if (!active || request !== routeRevision || value.workspacePath !== workspacePath) return
            openDesktop()
            workbenches?.run(Promise.reject(error))
          })
        }
        return afterOpen?.()
      }
      const pageNamespace = 'desktop.workspacePages'
      let pageLocaleMounted = false
      const registerPageLocale = messages => {
        if (pageLocaleMounted || !messages) return
        ctx.effect(() => ctx.locale.register(pageNamespace, messages), 'desktop workspace: page locale')
        pageLocaleMounted = true
      }
      const host = {
        t: (...args) => ctx.locale.bind(pageNamespace)(...args),
        get locale() { return ctx.locale.getSnapshot().active },
        setTheme(mode) { if (mode === 'light' || mode === 'dark') ctx.theme.setTheme(mode) },
        async getModelStatus(signal) { return (await import('/desktop-workspace/workspace-host.js')).getModelStatus(ctx, signal) },
        async listTasks(signal) { return (await import('/desktop-workspace/workspace-host.js')).listTasks(ctx, signal) },
        openTask(id) { return navigate('/chat', true, () => ctx.uiWorkspace.openSession(id)) },
        openCapability(name) {
          const sections = { settings: 'general', usage: 'enterprise-account', model: 'models' }
          if (Object.hasOwn(sections, name)) {
            window.dispatchEvent(new CustomEvent('dsh-desktop:open-settings-section', { detail: { id: sections[name] } }))
          }
        }
      }
      const select = (mode) => {
        if (mode === 'chat' && !value.connected) {
          resumeChatAfterSignIn = value.workspacePath === '/chat'
          publish({ signInPromptOpen: true })
          return false
        }
        const workspacePath = value.workspacePath ? '/chat' : undefined
        const dismissApp = mode === 'work' && value.mode !== 'work' && value.hostedApp
        routeRevision++
        leaveBot()
        if (value.workspaceNative && mode === 'chat') closePanel()
        resumeChatAfterSignIn = false
        publish({ mode, workspacePath, workspaceNative: false, pageId: undefined, remotePageId: undefined, signInPromptOpen: false })
        if (dismissApp) void window.dshEnterpriseChat.closeHostedApp(false).catch(() => { if (active) void readHostState() })
        return true
      }
      const refreshHistory = async (more = false) => {
        if (!value.connected || !window.dshEnterpriseChat) return
        if (value.historyPhase === 'loading') { if (!more) historyDirty = true; return }
        const request = ++historyRequest, epoch = value.epoch
        const page = more ? value.page + 1 : 1
        const lastPage = more ? page : Math.max(1, value.page)
        publish({ historyPhase: 'loading' })
        try {
          let items = more ? [...value.items] : [], response, fetchedPage = page
          for (let next = page; next <= lastPage; next++) {
            response = await window.dshEnterpriseChat.history(next)
            if (!active || request !== historyRequest || epoch !== value.epoch) return
            if (response.epoch !== epoch) { publish({ historyPhase: 'idle' }); return }
            fetchedPage = next
            items.push(...response.items)
            if (!response.hasMore) break
          }
publish({ items: [...new Map(items.map(item => [item.id, item])).values()], page: fetchedPage, hasMore: response.hasMore, historyPhase: 'ready' })
        } catch {
          if (active && request === historyRequest && epoch === value.epoch) publish({ historyPhase: 'error' })
        } finally {
          if (active && request === historyRequest && historyDirty) { historyDirty = false; void refreshHistory() }
        }
      }
      const deletion = createSessionDeletion(async (id, epoch) => {
        if (epoch !== value.epoch || !value.connected) throw new Error('Chat identity changed.')
        const response = await window.dshEnterpriseChat.remove(id, epoch)
        if (!active || epoch !== value.epoch || response.epoch !== epoch) return
        historyRequest++
        publish({ items: value.items.filter(item => item.id !== id), historyPhase: 'idle' })
        void refreshHistory()
      })
      const open = async (id) => {
        if (!select('chat')) return
        const request = routeRevision, epoch = value.epoch
        try {
          await window.dshEnterpriseChat.open(id)
          if (active && request === routeRevision && epoch === value.epoch) { publish({ conversationId: id }); void refreshHistory() }
        }
        catch { if (active && epoch === value.epoch) void readHostState() }
      }
      // Account notifications also follow ordinary enterprise reads. The host epoch,
      // shared by history responses and state updates, owns the in-memory history.
      const applyState = (next, refresh = false) => {
        const identityChanged = next.epoch !== value.epoch
        const signedIn = next.connected && !value.connected
        const resumeChat = signedIn && value.workspacePath === '/chat' && resumeChatAfterSignIn
        if (resumeChat) resumeChatAfterSignIn = false
        const conversationChanged = next.conversationId !== value.conversationId
        const becameReady = next.phase === 'ready' && value.phase !== 'ready'
        const clearHistory = identityChanged || !next.connected
        const remotePageId = value.remotePageId && next.connected && !identityChanged &&
          (next.navigation ? next.navigation.entries.some(entry =>
            entry.id === value.remotePageId || entry.id === remoteModuleAliases[value.remotePageId]) : true)
          ? value.remotePageId : undefined
        const remoteLost = value.remotePageId !== undefined && remotePageId === undefined
if (clearHistory) { historyRequest++; historyDirty = false; deletion.reset() }
        publish({
          ...next,
          remotePageId,
          ...(remoteLost ? { workspacePath: '/chat', workspaceNative: false } : {}),
          hostedApp: next.connected ? next.hostedApp : undefined,
          ...(clearHistory ? { items: [], page: 0, hasMore: false, historyPhase: 'idle' } : {}),
          signInPromptOpen: next.connected ? false : value.signInPromptOpen,
          pageId: next.navigation?.entries.find(entry => entry.active)?.id,
          mode: next.connected && !remoteLost ? resumeChat || signedIn && !value.workspacePath ? 'chat' : value.mode : 'work'
        })
        if (pendingRemoteId !== undefined && next.navigation !== undefined) {
          const id = pendingRemoteId
          pendingRemoteId = undefined
          const authorized = next.navigation.entries.find(entry => entry.id === id || entry.id === remoteModuleAliases[id])
          if (remotePageId === id && authorized) void openRemoteModule(authorized.id)
        }
        if (!next.connected) pendingRemoteId = undefined
        if (signedIn) window.dispatchEvent(new CustomEvent('dsh-desktop:close-settings'))
        if (next.connected && next.phase === 'ready' && (refresh || identityChanged || signedIn || conversationChanged || becameReady)) void refreshHistory()
      }
      const sync = async () => {
        const request = ++revision
        try {
          const next = await window.dshEnterpriseChat?.state()
          if (!active || request !== revision || !next) return
          applyState(next, true)
        } catch { /* A missed focus read must not paint the reconnect page. */ }
      }
      // One guarded read. It does not refresh history; sync() owns that on focus and visibility.
      const readHostState = async () => {
        const request = ++revision
        try {
          const next = await window.dshEnterpriseChat?.state()
          if (!active || request !== revision || !next) return
          applyState(next)
        } catch { /* Keep the last host snapshot. A missed read is not a dead session. */ }
      }
      return {
        snapshot: () => value,
        subscribe: (fn) => { listeners.add(fn); return () => listeners.delete(fn) },
        select, open, refreshHistory, deletion, navigate, openDesktop, openRemoteModule, host, registerPageLocale, setWorkspacePanelSource, workspaceEnabled: enabled,
        canGoBack: () => trail.length > 0,
        goBack() { navigate(trail.pop() || '/chat', false) },
        requestDelete(id, title, epoch) {
          if (value.connected && epoch === value.epoch && value.items.some(item => item.id === id)) deletion.request(id, title, epoch)
        },
        bindWorkbench(service) {
          workbenches = service
          const sync = () => {
            const snapshot = service.getSnapshot()
            publish({ nativeWork: snapshot.enabled === false || snapshot.state.active == null })
          }
          const unsubscribe = service.subscribe(sync)
          sync()
          return () => { unsubscribe(); workbenches = undefined; publish({ nativeWork: true }) }
        },
        dismissSignIn() { resumeChatAfterSignIn = false; publish({ signInPromptOpen: false }) },
        signIn() {
          publish({ signInPromptOpen: false })
          window.dispatchEvent(new CustomEvent('dsh-desktop:open-settings-section', { detail: { id: 'enterprise-account' } }))
        },
        async openPage(id) {
          if (!value.connected || !value.navigation?.entries.some(entry => entry.id === id)) return
          if (value.workspacePath) return openRemoteModule(id)
          leaveBot()
          ctx.layout.selectPanel(null)
          publish({ mode: 'chat', workspacePath: undefined, workspaceNative: false, pageId: id })
          const epoch = value.epoch
          try { await showEnterprisePage(id) }
          catch { if (active && epoch === value.epoch) void readHostState() }
        },
        openRemoteModule,
        choose(mode) {
          const inChatWorkspace = value.workspacePath === '/chat'
          if (inChatWorkspace && mode === value.mode) return true
          const currentChat = value.conversationId
          if (!select(mode)) return false
          if (mode === 'chat' && !(inChatWorkspace ? currentChat : value.conversationId === 'new')) void open('new')
          if (mode === 'work' && !inChatWorkspace && (!value.workLanding || value.panelOpen)) ctx.uiWorkspace.startSession()
          return true
        },
        start() {
          active = true
          const account = () => { void sync() }
          const visibility = () => { if (!document.hidden) void sync() }
// Older workspace hosts omit this registration. Failing here used to skip
// the enterprise menu sync, so More never received knowledge and the other pages.
          const hasNavigationHandler = typeof ctx.uiWorkspace.registerNavigationHandler === 'function'
          const disposeNavigation = hasNavigationHandler
            ? ctx.uiWorkspace.registerNavigationHandler((intent, workspaceId) => {
              if (intent === 'new' && workspaceId === undefined) {
                if (value.mode === 'chat') { void open('new'); return true }
                if (value.workspacePath === '/chat' && value.nativeWork && !value.panelOpen) {
                  const current = currentWorkSession(ctx.sessions.list.getSnapshot())
                  const live = current && ctx.sessions.binding(current.id)?.session.getSnapshot()
                  if (isBlankWorkSession(current, live)) return true
                  return 'reuse-blank'
                }
              }
              if (!value.workspacePath || value.mode === 'chat') select('work')
            })
            : () => {}
// This host never notifies session opens. A history click still replaces
// the work session, so reveal that column when chat is covering it.
const originalOpenSession = ctx.uiWorkspace.openSession
const revealWorkSession = hasNavigationHandler || typeof originalOpenSession !== 'function'
  ? null
  : function (target, source) {
    const result = originalOpenSession.call(this, target, source)
    if (typeof target === 'string' && value.mode === 'chat') select('work')
    return result
  }
if (revealWorkSession) ctx.uiWorkspace.openSession = revealWorkSession
          const settings = (event) => publish({ settingsOpen: event.detail?.open === true, ...(event.detail?.open ? {} : { settingsSurface: undefined }) })
          const approvals = (event) => publish({ approvalsOpen: event.detail?.open === true })
          // A sidebar account dialog is drawn by the renderer, so the native view yields the region.
          const accountDialog = (event) => publish({ accountDialogOpen: event.detail?.open === true })
          const settingsSurface = (event) => {
            const detail = event.detail
            if (detail?.close) { if (value.settingsSurface?.token === detail.token) publish({ settingsSurface: undefined }); return }
            if (detail?.bounds && typeof detail.section === 'string') publish({ settingsSurface: detail })
          }
          let workSession, unsubscribeWork = () => {}
          const workState = () => {
            const list = ctx.sessions.list.getSnapshot()
            const current = currentWorkSession(list)
            const session = current && ctx.sessions.binding(current.id)?.session
            if (session !== workSession) {
              unsubscribeWork()
              workSession = session
              unsubscribeWork = session ? session.subscribe(workState) : () => {}
            }
            publish({ workLanding: current ? isBlankWorkSession(current, session?.getSnapshot()) : list.phase === 'ready' })
          }
          const panel = () => {
            const { activePanelId } = ctx.layout.panelInfo.getSnapshot()
            // The layout subscription also fires when unrelated layout state changes.
            if (value.activePanelId === activePanelId) return
            const panelOpen = activePanelId !== null
            // A plugin can select a detail panel without publishing a menu row.
            // Keep it inside the current shell, including before menu discovery finishes.
            const route = value.workspacePath && panelOpen ? workspacePanelPath(activePanelId) : undefined
            if (panelOpen) leaveBot()
            if (panelOpen && value.mode !== 'work') select('work')
            const leavingPanel = value.workspaceNative && !panelOpen && value.activePanelId && value.workspacePath !== '/multi-agent-chat'
            publish({ panelOpen, activePanelId, remotePageId: undefined, ...(route ? { workspacePath: route, workspaceNative: true } :
              leavingPanel ? { workspacePath: '/chat', workspaceNative: false } : panelOpen ? { workspacePath: undefined, workspaceNative: false } : {}) })
          }
          const unsubscribe = ctx.layout.panelInfo.subscribe(panel)
          let stopBot = () => {}, stopBotSlots = () => {}
          let stopMainSlots = () => {}, stopWorkspaceLocale = () => {}
          if (enabled) {
            stopMainSlots = ctx.slots.subscribe('main', () => {
              syncWorkspaceEntries()
              if (value.workspaceNative && value.activePanelId && !hasPanel(value.activePanelId)) closePanel()
            })
            stopWorkspaceLocale = ctx.locale.subscribe(syncWorkspaceEntries)
            const source = createBotNavigation(ctx.slots)
            let entry
            const attachBot = () => {
              const next = source.snapshot()
              if (entry === next) return
              stopBot(); stopBot = () => {}; entry = next
              const bot = readBotReturn(entry)
              botAction = bot
              syncWorkspaceEntries()
              if (!bot) {
                if (isNativeBot()) publish({ workspacePath: '/chat', workspaceNative: false })
                return
              }
              const syncSurface = () => {
                if (bot.snapshot() === 'bot') {
                  closePanel()
                  publish({ mode: 'work', workspacePath: '/multi-agent-chat', workspaceNative: true, pageId: undefined, remotePageId: undefined })
                } else if (isNativeBot()) {
                  publish({ workspacePath: '/chat', workspaceNative: false })
                }
              }
              // Discovery can finish after a user has opened a page. A restored
              // plugin surface must not replace that page or its active panel.
              if (bot.snapshot() === 'bot' && !isNativeBot()) bot.back()
              else syncSurface()
              stopBot = bot.subscribe(syncSurface)
            }
            stopBotSlots = source.subscribe(attachBot)
            attachBot()
          }
          const unsubscribeSessions = ctx.sessions.list.subscribe(workState)
          const unsubscribeChat = window.dshEnterpriseChat?.subscribe?.((next) => {
            revision++
            applyState(next)
          })
          workState(); panel()
          window.addEventListener('dsh-desktop:enterprise-account-changed', account)
          window.addEventListener('dsh-desktop:settings-visibility', settings)
          window.addEventListener('dsh-desktop:approvals-visibility', approvals)
          window.addEventListener('dsh-desktop:account-dialog-visibility', accountDialog)
          window.addEventListener('dsh-desktop:settings-surface', settingsSurface)
          window.addEventListener('focus', sync)
          document.addEventListener('visibilitychange', visibility)
          void sync()
          return () => {
            active = false; deletion.reset(); revision++; historyRequest++; unsubscribe(); unsubscribeSessions(); unsubscribeWork(); unsubscribeChat?.()
            stopBot(); stopBotSlots(); stopMainSlots(); stopWorkspaceLocale()
            window.removeEventListener('dsh-desktop:enterprise-account-changed', account)
            disposeNavigation()
            if (revealWorkSession && ctx.uiWorkspace.openSession === revealWorkSession) ctx.uiWorkspace.openSession = originalOpenSession
            window.removeEventListener('dsh-desktop:settings-visibility', settings)
            window.removeEventListener('dsh-desktop:approvals-visibility', approvals)
            window.removeEventListener('dsh-desktop:account-dialog-visibility', accountDialog)
            window.removeEventListener('dsh-desktop:settings-surface', settingsSurface)
            window.removeEventListener('focus', sync)
            document.removeEventListener('visibilitychange', visibility)
          }
        }
      }
    }
    /** Cloud rows use the same title reveal speed and geometry as Harness sessions. */
    function CloudHistoryRow({ item, selected, navigation, t, deleteText, workspace }) {
      const [menuOpen, setMenuOpen] = React.useState(false)
      const title = React.useRef(null)
      const frame = React.useRef(0)
      const reset = () => {
        cancelAnimationFrame(frame.current)
        if (title.current) title.current.scrollLeft = 0
      }
      React.useEffect(() => reset, [item.title])
      React.useEffect(() => {
        if (!menuOpen) return
        // Clicking into the native Chat view blurs this document without a pointer event.
        const close = () => setMenuOpen(false)
        window.addEventListener('blur', close)
        return () => window.removeEventListener('blur', close)
      }, [menuOpen])
      const reveal = () => {
        reset()
        const element = title.current
        const distance = element.scrollWidth - element.clientWidth
        if (distance <= 8) return
        if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) { element.scrollLeft = distance; return }
        let start
        const tick = (now) => {
          start ??= now
          element.scrollLeft = Math.min(distance, (now - start) * .03)
          if (element.scrollLeft < distance) frame.current = requestAnimationFrame(tick)
        }
        frame.current = requestAnimationFrame(tick)
      }
      return React.createElement('div', { className: 'dshCloudHistoryRow' },
        React.createElement('button', { type: 'button', 'data-history-kind': 'chat', className: 'dshHistoryRow', 'aria-current': selected ? 'page' : undefined,
        title: item.title, onClick: () => navigation.open(item.id), onPointerEnter: reveal, onPointerLeave: reset, onFocus: reveal, onBlur: reset },
        React.createElement('span', { ref: title }, item.title || t('newChat')),
        React.createElement('time', { dateTime: new Date(item.updatedAt).toISOString() }, historyTime(item.updatedAt, t))),
        React.createElement(Menu, {
          open: menuOpen, onClose: () => setMenuOpen(false), portal: true, align: 'end', autoFocus: true, dense: true,
          animatePresence: workspace, listClassName: workspace ? 'dshWorkspacePopup' : undefined,
          anchor: React.createElement('button', { type: 'button', className: 'dshCloudHistoryActions', 'aria-label': deleteText('actions'), 'aria-haspopup': 'menu', 'aria-expanded': menuOpen, onClick: () => setMenuOpen(open => !open) }, '⋯')
        }, React.createElement(MenuItemButton, {
          danger: true, onSelect: () => {
            const epoch = navigation.snapshot().epoch
            setMenuOpen(false)
            setTimeout(() => navigation.requestDelete(item.id, item.title || t('newChat'), epoch), 0)
          }
        }, deleteText('menu'))))
    }
    /** Cloud identities stay namespaced; project ownership is projected by Harness. */
    function SharedCollection({ projects, items, mode, query, archivedOnly, searchPending = false, navigation, botNavigation, t, deleteText }) {
      const state = React.useSyncExternalStore(navigation.subscribe, navigation.snapshot)
      const grouped = state.workspacePath === '/chat' && mode === 'projects'
      const hiddenWorkspaceId = useHiddenBotWorkspace(botNavigation, mode === 'projects' && !grouped && typeof window.dshDesktop?.restartHarness === 'function')
      const initialHistoryLoading = state.historyPhase === 'loading' && state.page === 0
      const resultsPending = initialHistoryLoading || (mode === 'search' && searchPending)
      const search = query.trim().toLocaleLowerCase()
      const local = items.map(item => ({ ...item, key: `work:${item.id}`, kind: 'work' }))
      const cloud = archivedOnly ? [] : state.items.filter(item => (item.title || t('newChat')).toLocaleLowerCase().includes(search))
        .map(item => ({ ...item, key: `chat:${item.id}`, kind: 'chat', updatedAt: Date.parse(item.updatedAt) || 0 }))
      const rows = (grouped ? cloud : [...local, ...cloud]).sort((a, b) => Number(!!b.blank) - Number(!!a.blank) || Number(!!b.pinned) - Number(!!a.pinned) || b.updatedAt - a.updatedAt || a.key.localeCompare(b.key))
      const renderLocal = item => React.createElement('div', { key: item.key, 'data-history-kind': 'work' }, item.render(state.mode === 'work'))
      return React.createElement('div', { className: 'dshSharedCollection', 'data-mode': state.mode },
        projects(state.mode === 'work', hiddenWorkspaceId),
        grouped && local.map(renderLocal),
        (!grouped || state.connected) && React.createElement(ListSection, {
          className: 'dshRecentHistory',
          'aria-label': t(mode === 'projects' ? 'recent' : mode === 'search' ? 'results' : 'all'),
          headingClassName: 'dshHistoryHeading',
          heading: React.createElement('span', null, t(mode === 'projects' ? 'recent' : mode === 'search' ? 'results' : 'all')),
          after: React.createElement(React.Fragment, null,
            state.historyPhase === 'error' && React.createElement('button', { type: 'button', className: 'dshHistoryNotice', onClick: () => navigation.refreshHistory() }, t('historyError')),
            initialHistoryLoading && React.createElement('div', { className: 'dshHistoryNotice', role: 'status' }, t('historyLoading')),
            rows.length === 0 && !resultsPending && React.createElement('div', { className: 'dshHistoryNotice' }, t(search ? 'recentSearchEmpty' : 'recentEmpty')),
            state.hasMore && !archivedOnly && React.createElement('button', { type: 'button', className: 'dshHistoryNotice', disabled: state.historyPhase === 'loading', onClick: () => navigation.refreshHistory(true) }, t('more')))
        }, rows.map(item => item.kind === 'work'
          ? renderLocal(item)
          : React.createElement(CloudHistoryRow, { key: item.key, item, selected: state.mode === 'chat' && !state.pageId && state.conversationId === item.id, navigation, t, deleteText, workspace: state.workspacePath === '/chat' }))))
    }
    const historyDateFormatter = new Intl.DateTimeFormat(undefined, { month: 'numeric', day: 'numeric' })
    function historyTime(date, t) {
      const time = new Date(date).getTime()
      if (!Number.isFinite(time)) return ''
      const elapsed = Date.now() - time
      if (elapsed >= 0 && elapsed < 60000) return t('justNow')
      return historyDateFormatter.format(time)
    }
    /**
     * Modal surfaces take over the content area. Sidebar menus and tooltips
     * share it with Chat by fitting beside the native view.
     */
    function observeHostOverlays(report) {
      // Both steps of the Bot creation flow must remain above the native
      // enterprise view, even though the plugin doesn't set aria-modal.
      const botDialog = '.bt-pane > :is(.bt-newchat, .bt-create)[role="dialog"]'
      const dialogSelector = `[role="dialog"][aria-modal="true"], [role="alertdialog"][aria-modal="true"], dialog[open], ${botDialog}`
      // Some Harness builds bundle HoverCard before the marker patch is applied.
      const isBodyFloating = element => element.nodeType === 1 && element.id !== 'root' && !element.matches('.dshAccountMenu') && (
        element.matches('[role="menu"], [role="tooltip"][data-portal], [data-dsh-hover-card]') ||
        Boolean(element.style?.getPropertyValue('--dsh-hover-preview-fade'))
      )
      const sidebarTooltipSelector = ':is([data-dsh-sidebar-root], .bt-leftcol) [role="tooltip"]'
      const overlayCandidateSelector = 'dialog, [role="dialog"], [role="alertdialog"], [aria-modal], [role="menu"], [role="tooltip"], [data-dsh-hover-card]'
      const offsetProperty = '--dsh-sidebar-overlay-offset'
      const verticalOffsetProperty = '--dsh-sidebar-overlay-offset-y'
      const offsets = new Map()
      let bounds
      let modals = []
      let placement = { right: 0, railHint: undefined }
      let disposed = false
      let scheduled = false
      const readModals = () => [...document.querySelectorAll(dialogSelector)].filter(dialog =>
        dialog.checkVisibility({ checkVisibilityCSS: true }) &&
        (dialog.getAttribute('aria-modal') === 'true' || dialog.matches(`:modal, ${botDialog}`)))
      const fit = () => {
        let right = bounds?.x ?? 0
        let railHint
        // The account menu overlays the page instead of drawing beside it.
        const floating = bounds ? [
          ...[...document.body.children].filter(isBodyFloating),
          ...document.querySelectorAll(sidebarTooltipSelector)
        ] : []
        for (const element of offsets.keys()) {
          if (floating.includes(element)) continue
          element.style.removeProperty(offsetProperty)
          element.style.removeProperty(verticalOffsetProperty)
          offsets.delete(element)
          sizes.unobserve(element)
        }
        for (const element of floating) {
          if (!offsets.has(element)) sizes.observe(element)
          const previous = offsets.get(element) ?? { x: 0, y: 0 }
          // The global rail hint is painted above an overlapping native view.
          // Leave its anchor position and the document's viewport intact.
           const label = element.querySelector('[data-workspace-rail-hint]')
            if (label) {
             offsets.set(element, previous)
            if (element.checkVisibility({ checkVisibilityCSS: true })) {
              const rect = element.getBoundingClientRect()
              const text = label.textContent.replace(/[\s\p{Cc}]+/gu, ' ').trim().slice(0, 120)
              if (text && rect.width > 0 && rect.width <= 512 && rect.height > 0 && rect.height <= 64 && rect.right > bounds.x &&
                  rect.bottom > bounds.y && rect.top < bounds.y + bounds.height) {
                // The hint is painted by a native window above the embedded view.
                // Give it the bar geometry beside the collapsed rail: a wide pill
                // with small corners rather than the tooltip's text box.
                const rail = document.querySelector('.dshWorkspaceRail:not([aria-hidden=true])')
                const hovered = [...document.querySelectorAll('.dshWorkspaceRail [data-workspace-route]')]
                  .find(entry => (entry.getAttribute('aria-label') || '').trim() === text)
                const anchor = hovered ? hovered.getBoundingClientRect() : undefined
                const railRight = rail ? rail.getBoundingClientRect().right : rect.x
                const width = Math.min(240, Math.max(120, 32 + text.length * 14))
                const height = 33
                 railHint = {
                   text,
                   bounds: {
                     x: Math.round(Math.min(Math.max(0, anchor ? anchor.right : railRight + 8), Math.max(0, innerWidth - width - 8))),
                     y: Math.round(Math.min(Math.max(0, anchor ? anchor.top : rect.y + rect.height / 2 - height / 2), Math.max(0, innerHeight - height - 8))),
                     width, height
                   }
                 }
              }
            }
            continue
          }
          let offset = 0
          let offsetY = 0
          if (element.checkVisibility({ checkVisibilityCSS: true })) {
            const rect = element.getBoundingClientRect()
            const top = rect.top - previous.y
            if (rect.width > 0 && rect.bottom - previous.y > bounds.y && top < bounds.y + bounds.height) {
              const submenus = [...element.querySelectorAll('[role="menu"]')].map(menu => menu.getBoundingClientRect())
              // Use CSS pixels so reading back a translated rectangle at fractional
              // zoom cannot repeatedly change the offset by a fraction of a pixel.
              const left = Math.round(Math.min(rect.left, ...submenus.map(menu => menu.left)) - previous.x)
              const end = Math.round(Math.max(rect.right, ...submenus.map(menu => menu.right)) - previous.x)
              // Leave room for the floating surface's shadow along the native edge.
              const availableRight = bounds.x - 8
              if (end > availableRight) {
                // The collapsed More menu opens to the right of its trigger.
                if (!element.classList.contains('dshNavigationFlyout')) {
                  offset = Math.min(0, Math.max(12 - left, Math.floor(availableRight - end)))
                }
                const wideSidebar = bounds.wideSidebar
                const isHoverCard = element.hasAttribute('data-dsh-hover-card') || Boolean(element.style?.getPropertyValue('--dsh-hover-preview-fade'))
                if (wideSidebar && isHoverCard && left >= wideSidebar.right - 8 &&
                    left <= wideSidebar.right + 32 && rect.width <= wideSidebar.width - 16) {
                  offset = Math.floor(wideSidebar.right - 8 - end)
                  // Moving a row preview below the anchor keeps the hovered row hittable.
                  offsetY = top + 32 + rect.height <= window.innerHeight - 12 ? 32 : -Math.ceil(rect.height + 8)
                }
                right = Math.max(right, Math.ceil(end + offset + 8))
              }
            }
          }
          if (offset !== previous.x) {
            if (offset) element.style.setProperty(offsetProperty, `${offset}px`)
            else element.style.removeProperty(offsetProperty)
          }
          if (offsetY !== previous.y) {
            if (offsetY) element.style.setProperty(verticalOffsetProperty, `${offsetY}px`)
            else element.style.removeProperty(verticalOffsetProperty)
          }
          offsets.set(element, { x: offset, y: offsetY })
        }
        return { right, railHint }
      }
      const refresh = () => {
        if (disposed) return
        const open = readModals()
        const next = fit()
        const modalsChanged = open.length !== modals.length || open.some((dialog, index) => dialog !== modals[index])
        if (!modalsChanged && next.right === placement.right && JSON.stringify(next.railHint) === JSON.stringify(placement.railHint)) return
        modals = open
        placement = next
        report()
      }
      const schedule = () => {
        if (disposed || scheduled) return
        scheduled = true
        queueMicrotask(() => {
          scheduled = false
          refresh()
        })
      }
      const nodeAffectsOverlays = node => node?.nodeType === 1 && (
        isBodyFloating(node) || node.matches(overlayCandidateSelector) || node.querySelector(overlayCandidateSelector) !== null
      )
      const recordAffectsOverlays = record => {
        if (modals.length > 0 || offsets.size > 0) return true
        if (record.target === document.body || record.target?.parentElement === document.body) return true
        if (record.type === 'childList') {
          for (const node of record.addedNodes) if (nodeAffectsOverlays(node)) return true
          for (const node of record.removedNodes) if (nodeAffectsOverlays(node)) return true
          return false
        }
        return nodeAffectsOverlays(record.target)
      }
      const sizes = new ResizeObserver(schedule)
      const body = new MutationObserver(records => {
        if (document.hidden) return
        if (records.some(recordAffectsOverlays)) schedule()
      })
      body.observe(document.body, {
        childList: true,
        subtree: true,
        attributes: true,
        attributeFilter: ['role', 'aria-modal', 'open', 'hidden', 'style', 'class']
      })
      document.addEventListener('visibilitychange', schedule)
      modals = readModals()
      return {
        isModalOpen(surface) {
          const owner = surface?.closest?.(dialogSelector)
          return modals.some(dialog => dialog !== owner)
        },
        fitBeside(nextBounds) {
          bounds = nextBounds
          placement = fit()
          return placement
        },
        dispose() {
          disposed = true
          body.disconnect()
          sizes.disconnect()
          for (const element of offsets.keys()) {
            element.style.removeProperty(offsetProperty)
            element.style.removeProperty(verticalOffsetProperty)
          }
          document.removeEventListener('visibilitychange', schedule)
        }
      }
    }
    function HostedAppContent({ app, seat, sourcePath, t }) {
      const [command, setCommand] = React.useState('idle')
      const run = async (action) => {
        setCommand('pending')
        try { await action(); setCommand('idle') }
        catch { setCommand('error') }
      }
      const file = app.kind === 'knowledge-file'
      const backLabel = file || /^\/knowledge\/space(?:\/|$)/u.test(sourcePath ?? '') ? 'hostedFileBack' : /^\/(?:square|apps\/explore)(?:\/|$)/u.test(sourcePath ?? '') ? 'hostedAppBackToSquare' : 'hostedAppBack'
      return React.createElement(React.Fragment, null,
        React.createElement('header', { className: 'dshHostedAppHeader' },
          React.createElement('button', { className: 'dshHostedAppBack', type: 'button', disabled: command === 'pending', onClick: () => { void run(() => window.dshEnterpriseChat.closeHostedApp()) } },
            React.createElement(IconChevronLeftOutlineRegular, { size: 16, 'aria-hidden': true }),
            React.createElement('span', null, t(backLabel))),
          command === 'error' && React.createElement('span', { role: 'alert' }, t('hostedAppActionError'))),
        React.createElement('div', { ref: seat, className: 'dshModeBody' },
          app.phase === 'loading' && React.createElement('div', { className: 'dshChatStatus', role: 'status' }, t(file ? 'hostedFileLoading' : 'hostedAppLoading')),
          app.phase === 'error' && React.createElement('div', { className: 'dshChatStatus' },
            React.createElement('p', { role: 'alert' }, t(file ? 'hostedFileError' : 'hostedAppError')),
            React.createElement(Button, { type: 'button', variant: 'outline', disabled: command === 'pending', onClick: () => { void run(() => window.dshEnterpriseChat.retryHostedApp()) } }, t('hostedAppRetry')))))
    }

    function BotSidebarToggle({ slots, shortcuts, t }) {
      const name = 'sidebar.workspaces'
      const subscribe = React.useCallback(listener => slots.subscribe(name, listener), [slots])
      const snapshot = React.useCallback(() => slots.entries(name), [slots])
      const entries = React.useSyncExternalStore(subscribe, snapshot)
      const bot = React.useMemo(() => {
        if (!entries.length) return null
        const face = slots.entriesOfSlot(name)[0]?.inject?.()
        return typeof face?.actions?.surfaceMode === 'function' && face.actions.surfaceMode() === 'bot' &&
          typeof face.actions.setSidebarPref === 'function' && face.hooks?.sidebarPref && face.hooks?.frame && face.hooks?.ui ? face : null
      }, [entries, slots])
      return bot && React.createElement(BotSidebarButton, { bot, shortcuts, t })
    }

    // DS Bot 0.3.10 exposes its own preference and actions through its sidebar slot.
    function BotRailActions({ actions, t }) {
      const [seat, setSeat] = React.useState(null)
      React.useLayoutEffect(() => {
        let column
        const syncSeat = () => setSeat(column?.matches('[data-left="rail"]:not([data-leaving])')
          ? column.querySelector('.bt-rail-top') : null)
        const changes = new MutationObserver(syncSeat)
        const syncColumn = () => {
          changes.disconnect()
          column = document.body.querySelector(':scope > .bt-leftcol')
          if (column) changes.observe(column, { childList: true, subtree: true, attributes: true, attributeFilter: ['data-left', 'data-leaving'] })
          syncSeat()
        }
        const mounts = new MutationObserver(records => {
          if (records.some(record => [...record.addedNodes, ...record.removedNodes].some(node => node.matches?.('.bt-leftcol')))) syncColumn()
        })
        mounts.observe(document.body, { childList: true })
        syncColumn()
        return () => { mounts.disconnect(); changes.disconnect() }
      }, [])
      if (!seat) return null
      const { createPortal } = require('react-dom')
      return createPortal(React.createElement('div', { className: 'dshBotRailActions' },
        React.createElement('div', { className: 'dshBotRailBackSeat' }),
        React.createElement('button', { type: 'button', 'aria-label': t('create'), title: t('create'), onClick: () => actions.openNewChat('new') }, React.createElement(IconNewChatOutlineRegular, { size: 16, 'aria-hidden': true })),
        React.createElement('button', { type: 'button', 'aria-label': t('search'), title: t('search'), onClick: () => actions.openPalette() }, React.createElement(IconSearchOutlineRegular, { size: 16, 'aria-hidden': true }))), seat)
    }

    function BotSidebarButton({ bot, shortcuts, t }) {
      const { actions, hooks } = bot
      const preference = React.useSyncExternalStore(hooks.sidebarPref.subscribe, hooks.sidebarPref.getSnapshot)
      const frame = React.useSyncExternalStore(hooks.frame.subscribe, hooks.frame.getSnapshot)
      const readDrawer = () => hooks.ui.getSnapshot().leftDrawer === true
      const drawer = React.useSyncExternalStore(hooks.ui.subscribe, readDrawer)
      const canDock = frame.viewport >= frame.sidebarWidth + 420 // DS Bot's minimum conversation width
      const expanded = preference === 'open' && (canDock || drawer)
      const label = t(expanded ? 'collapse' : 'expand')
      const toggle = () => {
        actions.setSidebarPref(expanded ? 'rail' : 'open')
        actions.setLeftDrawer?.(!expanded && !canDock)
      }
      React.useLayoutEffect(() => {
        if (preference === 'hidden') actions.setSidebarPref('rail')
      }, [preference, actions])
      React.useEffect(() => {
        if (!shortcuts) return
        const onKeyDown = event => {
          if (event.defaultPrevented || event.isComposing || event.target?.closest?.('.xterm') ||
              document.querySelector('[aria-modal="true"], dialog:modal, #root[inert]')) return
          const binding = shortcuts.catalog.getSnapshot().find(row => row.id === 'sidebar.left.toggle')?.binding
          if (!binding || event.code !== binding.code || event.ctrlKey !== binding.modifiers.includes('control') ||
              event.altKey !== binding.modifiers.includes('alt') || event.shiftKey !== binding.modifiers.includes('shift') ||
              event.metaKey !== binding.modifiers.includes('meta')) return
          event.preventDefault()
          event.stopPropagation()
          if (!event.repeat) toggle()
        }
        // DS Bot listens on document capture for this same configured shortcut.
        window.addEventListener('keydown', onKeyDown, true)
        return () => window.removeEventListener('keydown', onKeyDown, true)
      })
      const toggleButton = React.createElement('button', {
        type: 'button', 'data-dsh-bot-sidebar-toggle': '', 'aria-label': label, 'aria-expanded': expanded, title: label,
        style: { '--dsh-bot-sidebar-width': `${frame.sidebarWidth}px` },
        onMouseDown: drawer ? event => event.stopPropagation() : undefined,
        onClick: toggle
      }, React.createElement(IconPanelLeftOutlineRegular, { size: 16, 'aria-hidden': true }))
      return React.createElement(React.Fragment, null, toggleButton,
        typeof actions.openNewChat === 'function' && typeof actions.openPalette === 'function' && React.createElement(BotRailActions, { actions, t }))
    }

    function ModeTabs({ mode, select, t, onAnimate }) {
      const tabs = React.useRef({})
      const keyDown = event => {
        if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return
        event.preventDefault()
        onAnimate?.(false)
        const next = event.key === 'Home' ? 'chat' : event.key === 'End' ? 'work' : mode === 'chat' ? 'work' : 'chat'
        if (select(next)) tabs.current[next]?.focus()
      }
      return React.createElement('div', { role: 'tablist', 'aria-label': t('label'), className: 'dshModesTabs', onKeyDown: keyDown },
        ...['chat', 'work'].map(key => React.createElement('button', {
          key, id: `dsh-mode-${key}`, type: 'button', role: 'tab', 'aria-selected': mode === key,
          'aria-controls': `dsh-panel-${key}`, tabIndex: mode === key ? 0 : -1,
          ref: node => { tabs.current[key] = node },
          onClick: event => { onAnimate?.(event.detail > 0 && key === 'work'); select(key) }
        }, t(key))))
    }

    function WorkspaceModePicker({ mode, select, t }) {
      const controls = useChatControls(true)
      return controls
        ? React.createElement(controls.ChatSegment, { label: t('label'), chat: t('chat'), work: t('work'), mode, onChange: select })
        : React.createElement(ModeTabs, { mode, select, t })
    }

    function canPickMode(state) {
      return state.mode === 'chat'
        ? !state.hostedApp && !state.pageId && state.conversationId === 'new' && state.landing !== false
        : state.nativeWork && state.workLanding && !state.panelOpen
    }

    function DesktopModeSeat({ navigation, fallback, ...props }) {
      const state = React.useSyncExternalStore(navigation.subscribe, navigation.snapshot)
      React.useEffect(() => navigation.start(), [navigation])
      if (navigation.workspaceEnabled && !state.workspacePath && fallback !== undefined) return fallback
      return React.createElement(DesktopModes, { navigation, ...props })
    }

    function DesktopModes({ work, columns, rightbarWidth, resizeHandle, navigation, t, locale, slots, shortcuts, botSidebarText }) {
      const state = React.useSyncExternalStore(navigation.subscribe, navigation.snapshot)
      const { mode, settingsOpen, settingsSurface } = state
      const inChatWorkspace = state.workspacePath === '/chat'
      const nativeWorkDock = inChatWorkspace && mode === 'work' && state.nativeWork && !state.panelOpen
      const showWorkspaceModePicker = inChatWorkspace && !state.remotePageId && !state.hostedApp
      const modePicker = React.useRef(null)
      const nativeChat = mode === 'chat' && (!state.workspacePath || inChatWorkspace)
      const workspaceView = Boolean(state.workspacePath && !inChatWorkspace && !state.remotePageId && !state.workspaceNative && !state.panelOpen)
      const workVisible = !workspaceView && !state.remotePageId && !nativeChat
      const workSeat = React.useRef(null)
      const previousPath = React.useRef(state.workspacePath)
      const [pendingArrival, setPendingArrival] = React.useState(undefined)
      React.useLayoutEffect(() => {
        if (previousPath.current === state.workspacePath) return
        setPendingArrival(previousPath.current && state.workspacePath ? { path: state.workspacePath, played: false } : undefined)
        previousPath.current = state.workspacePath
      }, [state.workspacePath])
      const arrival = pendingArrival?.path === state.workspacePath ? pendingArrival : undefined
      const nativePanelReady = state.activePanelId && workspacePanelPath(state.activePanelId) === state.workspacePath
      const workReady = workVisible && (!state.workspaceNative || nativePanelReady || state.workspacePath === '/multi-agent-chat')
      useWorkspaceContentArrival(workSeat, arrival, workReady)
      const workspaceDockOpen = mode === 'chat' && state.phase === 'ready' && state.workspaceDockOpen === true
      const panel = React.useRef(null)
      const remoteSeat = React.useRef(null)
      const hostedSeat = React.useRef(null)
      const [animateWork, setAnimateWork] = React.useState(false)
      const surfaceOpen = settingsOpen || state.approvalsOpen || state.accountDialogOpen
      const hostedApp = mode === 'chat' ? state.hostedApp : undefined
      const hostedAppSlug = hostedApp?.slug
      React.useLayoutEffect(() => {
        const frame = nativeWorkDock && panel.current?.closest('.pI_x6G_frame')
        if (!frame) return
        frame.style.setProperty('--dsh-workspace-dock-preference', `${rightbarWidth ?? 0}px`)
        return () => frame.style.removeProperty('--dsh-workspace-dock-preference')
      }, [nativeWorkDock, rightbarWidth])
      React.useEffect(() => {
        const bridge = window.dshEnterpriseChat
        if (!bridge) return
        const appRoot = document.getElementById('root')
        const modes = panel.current?.closest('.dshModes')
        const railSelector = '.bt-leftcol'
        let observedLeading
        let observedBotSidebar
        let sidebarPreviewColumn
        let railInset = 0
        let railFrame = null
        const rails = new Set()
        const present = () => {
          const botSidebar = document.body.querySelector(BOT_SIDEBAR_SELECTOR)
          if (botSidebar !== observedBotSidebar) {
            botSidebarState.disconnect()
            observedBotSidebar = botSidebar
            if (botSidebar) botSidebarState.observe(botSidebar, { attributes: true, attributeFilter: ['data-left', 'data-leaving', 'aria-hidden', 'hidden', 'class', 'style'] })
          }
          // A compact-aware plugin may retain its expanded layout box offscreen.
          const botSidebarMode = botSidebar?.matches(':not([data-leaving]):not([aria-hidden="true"]):not([hidden])') &&
            botSidebar.checkVisibility({ checkVisibilityCSS: true }) ? botSidebar.dataset.left : undefined
          const botSidebarDocked = botSidebarMode === 'open' || botSidebarMode === 'rail'
          if (modes) {
            // Both tabs follow the outer rail's visual edge, including its
            // slide animation (which does not trigger ResizeObserver).
            const baseLeft = modes.getBoundingClientRect().left - railInset
            const railGap = Number.parseFloat(getComputedStyle(modes).getPropertyValue('--dsk-shell-column-gap'))
            let nextInset = 0
            for (const rail of rails) {
              // A DS Bot drawer overlays the card, rather than moving it.
              if (rail === botSidebar && !botSidebarDocked) continue
              const bounds = rail.getBoundingClientRect()
              if (!bounds.width || !bounds.height) continue
              const right = rail === botSidebar ? Math.max(bounds.right, rail.offsetLeft + rail.offsetWidth) : bounds.right
              nextInset = Math.max(nextInset, Math.ceil(right + (Number.isFinite(railGap) ? railGap : 12) - baseLeft))
            }
            if (nextInset !== railInset) {
              railInset = nextInset
              if (railInset) modes.style.setProperty('--dsh-plugin-rail-inset', `${railInset}px`)
              else modes.style.removeProperty('--dsh-plugin-rail-inset')
            }
          }
          const rect = (state.remotePageId ? remoteSeat.current : panel.current)?.getBoundingClientRect()
          if (!rect) return
          const sidebar = document.querySelector('[data-dsh-sidebar-root]')
          // The preview overlays the grid. Crop the native view behind it without
          // changing the remote page's layout width or moving the Work panel.
          const preview = !inChatWorkspace && shellFrame?.hasAttribute('data-dsh-sidebar-preview') && sidebar?.closest('.pI_x6G_sidebarCol')
          const previewRight = preview ? preview.getBoundingClientRect().right + 6 : 0
          const sidebarRight = !preview && sidebar?.checkVisibility({ checkVisibilityCSS: true }) ? sidebar.getBoundingClientRect().right : 0
          // DS Bot folds the shell sidebar and portals its fixed-left replacement
          // to body. Its layout width stays stable during the slide-in animation.
          const botSidebarRight = botSidebarDocked ? botSidebar.getBoundingClientRect().width : 0
          const contentLeft = Math.max(rect.x, sidebarRight, botSidebarRight)
          // Native WebContentsView paints above DOM chrome regardless of z-index.
          // macOS moves the sidebar opener into this seat when the rail disappears.
          const leading = document.querySelector('[data-shell-leading]')
          if (leading !== observedLeading) {
            if (observedLeading) resize.unobserve(observedLeading)
            observedLeading = leading
            if (leading) resize.observe(leading)
          }
          const chrome = leading?.getBoundingClientRect()
          // Keep the title beside the native controls instead of adding a row.
          const baseX = chrome && chrome.bottom > rect.y && chrome.left < rect.right
            ? Math.max(contentLeft, chrome.right) : contentLeft
          // The native enterprise view paints above HTML, so start it below the host's mode switch.
          const pickerBottom = nativeChat && modePicker.current ? modePicker.current.getBoundingClientRect().bottom : rect.y
          const y = Math.max(rect.y, pickerBottom)
          const height = Math.max(0, rect.height - (y - rect.y))
          const modalPresent = surfaceOpen || Boolean(document.querySelector('[data-dsh-settings-overlay], .dshApprovalsDialog, .dshAccountDialog'))
          const remote = modalPresent && state.settingsProtocolVersion === 1 && settingsSurface
          const safeModePageOpen = document.documentElement.hasAttribute('data-dsh-safe-mode-page')
          const hostOverlayOpen = overlays.isModalOpen(remote?.element) || appRoot?.inert || document.documentElement.hasAttribute('data-dsh-about-open')
          const workspaceCard = inChatWorkspace && nativeChat && !remote
          const remotePage = mode === 'chat' && Boolean(state.remotePageId)
          const palette = hostPalette(workspaceCard || (remotePage && !remote))
          const card = workspaceCard ? panel.current : modes
          const cardStyle = card && typeof getComputedStyle === 'function' ? getComputedStyle(card) : undefined
          // Keep the native view inside the skin card's inner corners.
          const radius = (workspaceCard || !workspaceDockOpen) && cardStyle
            ? Math.max(0, Math.round((Number.parseFloat(cardStyle.borderTopLeftRadius) || 0) - (Number.parseFloat(cardStyle.borderTopWidth) || 0)))
            : 0
          const chatVisible = nativeChat && !modalPresent && !safeModePageOpen && !hostOverlayOpen && botSidebarMode !== 'drawer'
          const remotePageVisible = remotePage && !modalPresent && !safeModePageOpen && !hostOverlayOpen && botSidebarMode !== 'drawer'
          const settingsVisible = remote && !hostOverlayOpen && state.connected && remote.bounds.width > 0 && remote.bounds.height > 0
          // The account menu is host DOM above the native view. Capture the page
          // under it instead of narrowing the viewport, which reflows the page.
          const accountMenuOpen = state.phase === 'ready' && (nativeChat || remotePage) &&
            [...document.querySelectorAll('body > .dshAccountMenu')].some(menu => menu.checkVisibility({ checkVisibilityCSS: true }))
          const wideSidebar = chatVisible && document.querySelector('[data-dsh-sidebar-root][data-dsh-sidebar-wide="true"]')?.getBoundingClientRect()
          const overlayBounds = settingsVisible ? remote.bounds
            : chatVisible ? { x: Math.max(baseX, previewRight), y, height, wideSidebar }
              : remotePageVisible ? { x: rect.x, y, height } : undefined
          const { right: floatingRight, railHint } = overlays.fitBeside(overlayBounds)
          const visibleLeft = Math.min(rect.right, Math.max(baseX, previewRight, floatingRight))
          const x = preview ? baseX : visibleLeft
          const remoteBounds = remote && { ...remote.bounds, x: Math.max(remote.bounds.x, floatingRight),
            width: Math.max(0, remote.bounds.width - Math.max(0, floatingRight - remote.bounds.x)) }
          const hostedRect = chatVisible || remotePageVisible ? hostedSeat.current?.getBoundingClientRect() : undefined
          const hostedOffsetTarget = state.remotePageId ? remoteSeat.current : panel.current
          if (hostedRect && hostedOffsetTarget) hostedOffsetTarget.style.setProperty('--dsh-hosted-start-offset', `${visibleLeft - rect.x}px`)
          void bridge.present({
            visible: remote ? settingsVisible && remoteBounds.width > 0 : remotePageVisible || chatVisible,
            ...(state.remotePageId ? { workspaceModule: state.remotePageId } : {}),
            ...(remotePageVisible && document.documentElement.dataset.platform === 'darwin' &&
              document.documentElement.dataset.fullscreen !== 'true' && document.body.dataset.dshWorkspaceNavDensity === 'compact'
              ? { showNavigationToggle: true } : {}),
            ...(railHint ? { railHint } : {}),
            ...(modalPresent && !safeModePageOpen && (nativeChat || remotePage) ? { backdrop: true } : {}),
            ...(accountMenuOpen && !modalPresent && !safeModePageOpen ? { backdrop: true } : {}),
            ...(remote ? { settings: remote.section } : {}),
            ...(palette ? { palette } : {}),
            ...(workspaceCard ? { workspaceCard } : {}),
            radius,
            bounds: remote ? remoteBounds : { x, y, width: Math.max(0, rect.right - x), height },
            ...(!remote && preview && visibleLeft > x ? { coveredLeft: visibleLeft - x } : {}),
            ...(hostedRect ? { hostedAppBounds: { x: visibleLeft, y: hostedRect.y, width: Math.max(0, hostedRect.right - visibleLeft), height: Math.max(0, hostedRect.height) } } : {}),
            theme: document.body.hasAttribute('data-ds-dark-theme') ? 'dark' : 'light',
            locale: locale.getSnapshot().active === 'zh' ? 'zh' : 'en'
          }).catch(() => {})
        }
        // The native view follows the host's modal interaction boundary.
        // Onboarding makes #root inert while its dialog lives in a body portal.
        const interaction = new MutationObserver(present)
        if (appRoot) interaction.observe(appRoot, { attributes: true, attributeFilter: ['inert'] })
        // About covers Chat and remote settings. The recovery page covers Chat only.
        interaction.observe(document.documentElement, { attributes: true, attributeFilter: ['data-dsh-about-open', 'data-dsh-safe-mode-page', 'data-fullscreen'] })
        const resize = new ResizeObserver(entries => {
          const workArea = nativeWorkDock && entries.find(entry => entry.target === modes)
          // Inline-size containment would disable this element's column subgrid.
          if (workArea) modes.toggleAttribute('data-workspace-narrow-dock', workArea.contentRect.width < 640)
          present()
        })
        const followRailMotion = () => {
          if (railFrame !== null) return
          railFrame = requestAnimationFrame(() => {
            railFrame = null
            present()
            if ([...rails, sidebarPreviewColumn].some(rail => rail?.getAnimations?.().some(animation =>
              animation.pending || animation.playState === 'running'))) followRailMotion()
          })
        }
        const railMotionEvents = ['animationstart', 'transitionrun']
        const onRailMotion = event => {
          if (event.target === event.currentTarget) followRailMotion()
        }
        const observeRailMotion = (rail, observe) => {
          for (const event of railMotionEvents) {
            if (observe) rail.addEventListener(event, onRailMotion)
            else rail.removeEventListener(event, onRailMotion)
          }
        }
        const onPreviewMotion = event => {
          if (event.target === sidebarPreviewColumn && event.propertyName === 'translate') followRailMotion()
        }
        const syncRails = () => {
          const current = new Set(document.querySelectorAll(railSelector))
          for (const rail of rails) {
            if (!current.has(rail)) {
              observeRailMotion(rail, false)
              resize.unobserve(rail)
              rails.delete(rail)
            }
          }
          for (const rail of current) {
            if (!rails.has(rail)) {
              resize.observe(rail)
              observeRailMotion(rail, true)
              rails.add(rail)
              followRailMotion()
            }
          }
          modes?.toggleAttribute('data-dsh-plugin-rail-inset', rails.size > 0)
        }
        const railMount = new MutationObserver(records => {
          const affectsRail = node => node.nodeType === 1 && (node.matches(railSelector) || node.querySelector(railSelector))
          if (records.some(record => !workSeat.current?.contains(record.target) && [...record.addedNodes, ...record.removedNodes].some(affectsRail))) {
            syncRails()
            present()
          }
        })
        railMount.observe(document.body, { childList: true, subtree: true })
        // The account menu portals on open and unmounts on close.
        const accountMenuMount = new MutationObserver(records => {
          const affectsMenu = node => node.nodeType === 1 &&
            (node.matches('.dshAccountMenu') || node.querySelector('.dshAccountMenu') !== null)
          if (records.some(record => [...record.addedNodes, ...record.removedNodes].some(affectsMenu))) present()
        })
        accountMenuMount.observe(document.body, { childList: true })
        syncRails()
        if (modes) resize.observe(modes)
        if (panel.current) resize.observe(panel.current)
        if (modePicker.current) resize.observe(modePicker.current)
        if (remoteSeat.current) resize.observe(remoteSeat.current)
        if (hostedSeat.current) resize.observe(hostedSeat.current)
        const sidebar = document.querySelector('[data-dsh-sidebar-root]')
        if (sidebar) {
          resize.observe(sidebar)
          sidebarPreviewColumn = sidebar.closest('.pI_x6G_sidebarCol')
          sidebarPreviewColumn?.addEventListener('transitionrun', onPreviewMotion)
        }
        const botSidebarState = new MutationObserver(present)
        // Watch the leading seat and the portalled sidebar without scanning the
        // conversation subtree or reacting to the temporary palette probe.
        const chromeLayout = new MutationObserver(records => {
          if (records.some(record => record.target !== document.body) ||
              document.body.querySelector(BOT_SIDEBAR_SELECTOR) !== observedBotSidebar) present()
        })
        const frame = panel.current?.closest('.dshModes')?.parentElement
        const shellFrame = frame?.closest('.pI_x6G_frame') ?? frame
        if (shellFrame) chromeLayout.observe(shellFrame, { childList: true, attributes: true, attributeFilter: ['data-sidebar-collapsed', 'data-dsh-sidebar-preview'] })
        chromeLayout.observe(document.body, { childList: true })
        const presentationStyle = new MutationObserver(present)
        presentationStyle.observe(document.body, { attributes: true, attributeFilter: ['data-ds-dark-theme', 'data-dsh-workspace-nav-density', 'data-dsh-workspace-native'] })
        const overlays = observeHostOverlays(present)
        const unsubscribeLocale = locale.subscribe(present)
        window.addEventListener('resize', present)
        present()
        return () => {
          modes?.removeAttribute('data-workspace-narrow-dock')
          railMount.disconnect()
          accountMenuMount.disconnect()
          sidebarPreviewColumn?.removeEventListener('transitionrun', onPreviewMotion)
          for (const rail of rails) observeRailMotion(rail, false)
          if (railFrame !== null) cancelAnimationFrame(railFrame)
          modes?.removeAttribute('data-dsh-plugin-rail-inset')
          if (railInset) modes?.style.removeProperty('--dsh-plugin-rail-inset')
          overlays.dispose(); interaction.disconnect(); resize.disconnect(); botSidebarState.disconnect(); chromeLayout.disconnect(); presentationStyle.disconnect(); unsubscribeLocale(); window.removeEventListener('resize', present)
        }
      }, [mode, state.workspacePath, state.remotePageId, surfaceOpen, hostedAppSlug, settingsSurface, state.connected, state.settingsProtocolVersion, workspaceDockOpen, showWorkspaceModePicker, nativeWorkDock, locale])
      React.useEffect(() => () => {
        void window.dshEnterpriseChat?.present({ visible: false, bounds: { x: 0, y: 48, width: 0, height: 0 }, theme: 'light' }).catch(() => {})
      }, [])
      const showLegacyModePicker = !state.workspacePath && !settingsOpen && canPickMode(state)
      return React.createElement('div', {
        className: 'dshModes', 'data-dsh-workspace-dock': workspaceDockOpen ? '' : undefined,
        'data-workspace-native-dock': nativeWorkDock ? '' : undefined
      },
        !state.workspacePath && document.documentElement.dataset.platform === 'darwin' && slots.entriesOfSlot &&
          React.createElement(BotSidebarToggle, { slots, shortcuts, t: botSidebarText }),
        state.signInPromptOpen && React.createElement(Modal, {
          open: true, title: t('signInTitle'), closeLabel: t('close'), onClose: navigation.dismissSignIn,
          footer: React.createElement('div', { className: 'dshChatSignInActions' },
            React.createElement(Button, { type: 'button', variant: 'outline', onClick: navigation.dismissSignIn }, t('continueWork')),
            React.createElement(Button, { type: 'button', variant: 'primary', onClick: navigation.signIn }, t('signIn')))
        }, React.createElement('p', { className: 'dshChatSignInDescription' }, t('signInDescription'))),
        showLegacyModePicker && React.createElement('header', { className: 'dshModesHeader' },
          React.createElement(ModeTabs, { mode, select: navigation.choose, t, onAnimate: setAnimateWork })),
        React.createElement('section', { ref: workSeat, id: 'dsh-panel-work', role: 'tabpanel', 'aria-label': t('work'), hidden: !workVisible, className: 'dshModeBody dshWorkContent', 'data-reveal-controls': animateWork, onTransitionEnd: event => { if (event.propertyName === 'clip-path') setAnimateWork(false) }, style: { '--dsh-work-rightbar-width': `${rightbarWidth ?? 0}px`, ...(columns ? { '--dsh-work-columns': columns } : {}) } },
          React.createElement('span', { className: 'dshWorkspacePageDrag', 'aria-hidden': true }), work, resizeHandle),
        workspaceView && React.createElement(WorkspaceView, { navigation, path: state.workspacePath, arrival, t }),
        state.remotePageId && React.createElement('section', {
          ref: remoteSeat, id: 'dsh-panel-remote', role: 'tabpanel', 'aria-label': t('chat'),
          className: 'dshModeBody dshRemoteContent', 'data-dsh-remote-module': state.remotePageId,
          'data-dsh-guest-navigation-toggle': state.phase === 'ready' && !hostedApp ? '' : undefined
        }, hostedApp ? React.createElement(HostedAppContent, { key: hostedAppSlug, app: hostedApp, seat: hostedSeat, sourcePath: state.path, t }) : null),
        React.createElement('section', { ref: panel, id: 'dsh-panel-chat', role: 'tabpanel', 'aria-label': t('chat'), hidden: !nativeChat, className: 'dshModeBody' },
          hostedApp && !state.remotePageId ? React.createElement(HostedAppContent, { key: hostedAppSlug, app: hostedApp, seat: hostedSeat, sourcePath: state.path, t }) : React.createElement('div', { className: 'dshChatStatus', role: 'status' },
            React.createElement('p', null, state.phase === 'error' ? t('error') : state.phase === 'ready' ? '' : t('loading')),
            state.connected && state.phase === 'error' && React.createElement('button', { type: 'button', onClick: () => { void window.dshEnterpriseChat.retry().catch(() => {}) } }, t('retry')))),
        showWorkspaceModePicker && React.createElement('div', { ref: modePicker, className: 'dshWorkspaceModePicker' },
          React.createElement(WorkspaceModePicker, { mode, select: navigation.choose, t })))
    }
    const NAV_ICON_PATHS = {
      new: 'M12 20H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v7M16 16v6m-3-3h6M7 8h10M7 12h5',
      knowledge: 'M5 3h14v18H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Zm0 14h14M7 6h8',
      channel: 'M5 3h14v18l-7-4-7 4V3Zm7 3v8m-4-4h8',
      apps: 'M8 5V3h8v2M3 7h18v14H3V7Zm0 5h18M9 10v5h6v-5',
      tools: 'M14.7 6.3a5.5 5.5 0 0 0-7 7L3 18a2.1 2.1 0 0 0 3 3l4.7-4.7a5.5 5.5 0 0 0 7-7l-3.5 3.5-3-3 3.5-3.5Z',
      skills: 'M5 3h14v18H5V3Zm3 4h8M8 11h8M8 15h5',
      square: 'M3 4h6v6H3V4Zm12 0h6v6h-6V4ZM3 14h6v6H3v-6Zm12 0h6v6h-6v-6',
      reorder: 'M8 4v16m-3-3 3 3 3-3M16 20V4m-3 3 3-3 3 3',
      more: 'M5 12h.01M12 12h.01M19 12h.01'
    }
    function ResourceIcon({ id, size = 16 }) {
      return React.createElement(ReferenceIconRegular, { kind: { skills: 'skill', tools: 'tool', knowledge: 'folder' }[id], size })
    }
    function NavigationIcon({ id, size = 16 }) {
      return React.createElement('svg', { width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: id === 'more' ? 3 : 1.5, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true },
        React.createElement('path', { d: NAV_ICON_PATHS[id === 'capabilities' ? 'skills' : id] || NAV_ICON_PATHS.apps }))
    }
    function collapsedNavigationAnchor() {
      const rail = document.querySelector('[data-dsh-sidebar-root]')
      const trigger = rail?.querySelector('[data-navigation-id="more"]')
      if (!trigger) return null
      const bounds = trigger.getBoundingClientRect()
      return new DOMRect(rail.getBoundingClientRect().right, bounds.top, 0, bounds.height)
    }

    const BOT_FOOTER_SLOT = 'sidebar.footer.action'
    const BOT_RETURN_ID = 'bot-return'
    const BOT_SIDEBAR_SELECTOR = ':scope > .bt-leftcol[data-left]'
    const BOT_ACCOUNT_MENU_SELECTOR = ':scope > .bt-account-menu[role="menu"]'
    const BOT_MENU_HIDDEN = 'data-dsh-bot-menu-hidden'
    const EMPTY_BOT_SOURCE = { subscribe: () => () => {}, snapshot: () => undefined }
    function HiddenBotReturn() { return null }

    function createBotNavigation(slots) {
      const snapshot = () => slots.entries(BOT_FOOTER_SLOT).find(entry =>
        entry.options.id === BOT_RETURN_ID && entry.component !== HiddenBotReturn)
      return {
        snapshot,
        subscribe: listener => slots.subscribe(BOT_FOOTER_SLOT, listener),
        hideFooter: entry => slots.inject(BOT_FOOTER_SLOT, () => slots.register({
          name: BOT_FOOTER_SLOT, id: BOT_RETURN_ID, priority: (entry.options.priority ?? 0) - 1
        }, HiddenBotReturn))
      }
    }

    function readBotReturn(entry) {
      // DS Bot 0.3.9 exposes its surface and switch action through this registration.
      // Keep its own footer entry available if a later version changes that face.
      try {
        const face = entry?.inject?.()
        const surface = face?.hooks?.surface
        const roster = face?.hooks?.roster
        const actions = face?.actions
        if (typeof surface?.subscribe !== 'function' || typeof surface.getSnapshot !== 'function' || typeof actions?.setSurface !== 'function') return undefined
        const workspace = typeof roster?.subscribe === 'function' && typeof roster.getSnapshot === 'function'
          ? { subscribe: listener => roster.subscribe(listener), snapshot: () => roster.getSnapshot()?.workspaceId }
          : EMPTY_BOT_SOURCE
        return {
          subscribe: listener => surface.subscribe(listener),
          snapshot: () => surface.getSnapshot()?.mode,
          workspace,
          open: () => actions.setSurface('bot'),
          back: () => actions.setSurface('agent')
        }
      } catch (error) {
        console.warn('Could not read the DS Bot sidebar action', error)
        return undefined
      }
    }

    function useBotReturn(botNavigation = EMPTY_BOT_SOURCE) {
      const entry = React.useSyncExternalStore(botNavigation.subscribe, botNavigation.snapshot)
      const action = React.useMemo(() => readBotReturn(entry), [entry])
      return { entry, action }
    }

    function useHiddenBotWorkspace(botNavigation, enabled) {
      const { action } = useBotReturn(enabled ? botNavigation : undefined)
      const surface = action ?? EMPTY_BOT_SOURCE
      const workspace = action?.workspace ?? EMPTY_BOT_SOURCE
      const mode = React.useSyncExternalStore(surface.subscribe, surface.snapshot)
      const teamId = React.useSyncExternalStore(workspace.subscribe, workspace.snapshot)
      const candidate = mode === 'agent' && typeof teamId === 'string' && teamId ? teamId : undefined
      const [verified, setVerified] = React.useState(null)
      React.useEffect(() => {
        setVerified(null)
        if (!candidate) return
        const controller = new AbortController()
        void fetch('/api/desktop-ds-bot-workspace', { signal: controller.signal, cache: 'no-store' })
          .then(response => response.ok ? response.json() : null)
          .then(result => {
            if (!controller.signal.aborted && result?.workspaceId === candidate) setVerified({ action, id: candidate })
          })
          .catch(error => {
            if (!controller.signal.aborted) console.warn('Could not verify the desktop DS Bot workspace', error)
          })
        return () => controller.abort()
      }, [action, candidate])
      return verified?.action === action && verified?.id === candidate ? candidate : undefined
    }

    function useBotBackSeat(active) {
      const [seat, setSeat] = React.useState(null)
      React.useLayoutEffect(() => {
        if (!active) { setSeat(null); return }
        const root = document.getElementById('root')
        let column
        const columnObserver = new MutationObserver(sync)
        const bodyObserver = new MutationObserver(sync)
        function sync() {
          const current = document.body.querySelector(BOT_SIDEBAR_SELECTOR)
          if (current !== column) {
            columnObserver.disconnect()
            column = current
            if (column) columnObserver.observe(column, { childList: true, subtree: true, attributes: true, attributeFilter: ['data-left', 'data-leaving', 'aria-hidden', 'hidden'] })
          }
          const visible = !root?.inert && column?.matches(':not([data-leaving]):not([aria-hidden="true"]):not([hidden])')
          const seat = visible ? column.querySelector(':scope > .bt-side > .bt-side-top > span.bt-brand, :scope > .bt-side > .bt-rail-top') : null
          setSeat(seat?.querySelector('.dshBotRailBackSeat') ?? seat)
        }
        bodyObserver.observe(document.body, { childList: true })
        if (root) bodyObserver.observe(root, { attributes: true, attributeFilter: ['inert'] })
        sync()
        return () => { bodyObserver.disconnect(); columnObserver.disconnect() }
      }, [active])
      return active ? seat : null
    }

    function findOldBotSwitch(menu, label) {
      // DS Bot 0.3.9 supplies no ID for this action. Require its localized label
      // and both paths of its switch glyph inside the account menu.
      const matches = [...(menu?.querySelectorAll(':scope > button[role="menuitem"]') ?? [])].filter(button =>
        button.querySelector(':scope > .bt-menu-label')?.textContent === label &&
        button.querySelector(':scope > svg:has(> path[d="M4 7h9.5M10.5 3.5L14 7l-3.5 3.5"]):has(> path[d="M16 13H6.5M9.5 9.5L6 13l3.5 3.5"])'))
      return matches.length === 1 ? matches[0] : undefined
    }

    function hideOldBotSwitch(backButton, label) {
      let menu, hiddenButton, restore
      const menuObserver = new MutationObserver(sync)
      const bodyObserver = new MutationObserver(sync)
      function sync() {
        const menus = document.body.querySelectorAll(BOT_ACCOUNT_MENU_SELECTOR)
        const current = menus.length === 1 ? menus[0] : undefined
        if (menu !== current) {
          menuObserver.disconnect()
          menu = current
          if (menu) menuObserver.observe(menu, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['d', 'role', 'class'] })
        }
        const button = backButton.isConnected && backButton.checkVisibility() ? findOldBotSwitch(menu, label) : undefined
        if (button === hiddenButton) return
        restore?.()
        restore = undefined
        hiddenButton = button
        if (!button) return
        const separator = button.previousElementSibling
        const spacer = separator?.matches('.bt-menu-sep[role="separator"]') ? separator : undefined
        const previousDisabled = button.disabled
        const hadFocus = document.activeElement === button
        // DS Bot's Arrow/Home/End handling enumerates enabled buttons.
        button.disabled = true
        button.setAttribute(BOT_MENU_HIDDEN, '')
        spacer?.setAttribute(BOT_MENU_HIDDEN, '')
        if (hadFocus) menu.querySelector(':scope > button[role="menuitem"]:not(:disabled)')?.focus()
        restore = () => {
          button.disabled = previousDisabled
          button.removeAttribute(BOT_MENU_HIDDEN)
          spacer?.removeAttribute(BOT_MENU_HIDDEN)
        }
      }
      bodyObserver.observe(document.body, { childList: true })
      sync()
      return () => { bodyObserver.disconnect(); menuObserver.disconnect(); restore?.() }
    }

    function BotSidebarBackButton({ action, t, botText }) {
      const mode = React.useSyncExternalStore(action.subscribe, action.snapshot)
      const seat = useBotBackSeat(mode === 'bot')
      const button = React.useRef(null)
      const oldLabel = botText('Classic Agent mode')
      React.useLayoutEffect(() => {
        if (seat && button.current && typeof oldLabel === 'string') return hideOldBotSwitch(button.current, oldLabel)
      }, [seat, oldLabel])
      if (!seat) return null
      const label = t('botBackToAgent')
      const rail = seat.closest('.bt-rail-top') !== null
      const brand = seat.firstElementChild
      // The 0.3.9 title is a plain span. A different title shape keeps its plugin rendering.
      const showTitle = !rail && brand?.matches('span:not([class])') && brand.textContent === 'DS Bot'
      const back = React.createElement('button', {
        ref: button, type: 'button', className: 'dshBotSidebarBack', 'aria-label': label, title: label, onClick: action.back
      }, React.createElement(IconChevronLeftOutlineRegular, { size: 16 }), rail ? null : t('botBack'))
      return require('react-dom').createPortal(React.createElement(React.Fragment, null, back,
        showTitle && React.createElement('span', { className: 'dshBotSidebarTitle' }, t('multiAgentCollaboration'))), seat)
    }

    function BotSidebarBack({ botNavigation, t, botText }) {
      const { action } = useBotReturn(botNavigation)
      return action ? React.createElement(BotSidebarBackButton, { action, t, botText }) : null
    }

    const NAVIGATION_ORDER_KEY = 'dsh-desktop-navigation-order'
    const VISIBLE_NAVIGATION_COUNT = 5

    function readNavigationOrder() {
      try {
        const value = JSON.parse(window.localStorage.getItem(NAVIGATION_ORDER_KEY) || '[]')
        return Array.isArray(value) ? [...new Set(value.filter(id => typeof id === 'string' && (id === BOT_RETURN_ID || /^(web|local):.+/.test(id))))] : []
      } catch {
        console.warn('[desktop-navigation] Could not read saved order; using the default order')
        return []
      }
    }

    function orderNavigationItems(items, order) {
      const remaining = new Map(items.map(item => [item.id, item]))
      const sorted = []
      for (const id of order) {
        if (!remaining.has(id)) continue
        sorted.push(remaining.get(id))
        remaining.delete(id)
      }
      return [...sorted, ...remaining.values()]
    }

    function NavigationOrderDialog({ items, order, onSave, onClose, t }) {
      const [draft, setDraft] = React.useState(() => items.map(item => item.id))
      const [error, setError] = React.useState(null)
      const [dropTarget, setDropTarget] = React.useState(null)
      const dragged = React.useRef(null)
      const sorted = orderNavigationItems(items, draft)
      const move = (id, target) => {
        const ids = sorted.map(item => item.id)
        const from = ids.indexOf(id)
        if (from < 0 || target < 0 || target >= ids.length || from === target) return
        ids.splice(from, 1)
        ids.splice(target, 0, id)
        setDraft(ids)
      }
      const save = () => {
        const ids = sorted.map(item => item.id)
        const next = [...ids, ...order.filter(id => !ids.includes(id))]
        try {
          window.localStorage.setItem(NAVIGATION_ORDER_KEY, JSON.stringify(next))
          onSave(next)
        } catch {
          setError(t('navigationOrderError'))
        }
      }
      return React.createElement(Modal, {
        open: true, title: t('reorderNavigation'), description: t('navigationOrderDescription'), closeLabel: t('close'), onClose,
        className: 'dshNavigationOrderDialog',
        footer: React.createElement('div', { className: 'dshChatSignInActions' },
          React.createElement(Button, { variant: 'outline', onClick: onClose }, t('navigationOrderCancel')),
          React.createElement(Button, { variant: 'primary', onClick: save }, t('navigationOrderSave')))
      },
      React.createElement('ol', { className: 'dshNavigationOrderList', 'aria-label': t('reorderNavigation'), 'aria-live': 'polite' },
        sorted.map((item, index) => React.createElement('li', {
          key: item.id, draggable: true, 'data-navigation-order-id': item.id, 'data-drop-target': dropTarget === item.id,
          onDragStart: event => { dragged.current = item.id; event.dataTransfer.effectAllowed = 'move'; event.dataTransfer.setData('text/plain', item.id) },
          onDragEnd: () => { dragged.current = null; setDropTarget(null) },
          onDragOver: event => { if (!sorted.some(entry => entry.id === dragged.current)) return; event.preventDefault(); event.dataTransfer.dropEffect = 'move'; setDropTarget(item.id) },
          onDrop: event => { event.preventDefault(); move(dragged.current, index); dragged.current = null; setDropTarget(null) }
        },
        React.createElement('span', { className: 'dshNavigationOrderGrip', 'aria-hidden': true }, '⠿'),
        React.createElement('span', { className: 'dshNavigationOrderLabel' }, item.label),
        React.createElement('span', { className: 'dshNavigationOrderPlacement' }, t(index < VISIBLE_NAVIGATION_COUNT ? 'navigationDirect' : 'navigationOverflow')),
        React.createElement(Button, { variant: 'ghost', size: 'sm', disabled: index === 0, 'aria-label': `${t('navigationMoveUp')}: ${item.label}`, onClick: () => move(item.id, index - 1) }, '↑'),
        React.createElement(Button, { variant: 'ghost', size: 'sm', disabled: index === sorted.length - 1, 'data-modal-autofocus': index === 0 && sorted.length > 1 ? '' : undefined, 'aria-label': `${t('navigationMoveDown')}: ${item.label}`, onClick: () => move(item.id, index + 1) }, '↓')))),
      error && React.createElement('p', { role: 'alert' }, error))
    }

    const WORKSPACE_CHROME_NS = 'desktop.workspaceChrome'
    const WORKSPACE_CHROME_COPY = {
      zh: {
        chat: 'AI 对话', 'multi-agent-chat': MODES_COPY.zh.multiAgentCollaboration, 'ai-chat': '代码工作台',
        'ai-image-generation': '图像生成', 'project-board': '任务看板',
        plugins: '插件', knowledge: '知识空间', channel: '订阅', apps: '应用', skills: '工具与技能', square: '发现广场',
        lab: '组件实验室', charts: '数据图表', icons: '图标库', templates: '整页模板', admin: 'AI 管理后台',
        components: 'AI 组件目录', settings: '设置', model: '模型连接', harness: '任务执行台',
        'templates/dashboard': '通用仪表盘', 'templates/marketing': '营销分析', 'templates/finance': '财务分析',
        'templates/hr': '人力资源', 'templates/medical-profile': '健康档案',
        toolbar: '桌面窗口工具栏', expand: '展开导航栏', collapse: '收起导航栏', workspace: '工作台',
        navigation: '工作台导航', quickNavigation: '工作台快捷导航', spaces: '工作空间',
        dark: '切换深色模式', light: '切换浅色模式', native: '桌面会话与插件', unavailable: '工作台导航加载失败',
        loading: '正在打开工作台…'
      },
      en: {
        chat: 'AI chat', 'multi-agent-chat': MODES_COPY.en.multiAgentCollaboration, 'ai-chat': 'Code workspace',
        'ai-image-generation': 'Image generation', 'project-board': 'Task board',
        plugins: 'Plugins', knowledge: 'Knowledge', channel: 'Subscriptions', apps: 'Apps', skills: 'Tools and skills', square: 'Discover',
        lab: 'Component lab', charts: 'Charts', icons: 'Icons', templates: 'Page templates', admin: 'AI administration',
        components: 'AI components', settings: 'Settings', model: 'Model connection', harness: 'Task console',
        'templates/dashboard': 'Dashboard', 'templates/marketing': 'Marketing analytics', 'templates/finance': 'Financial analytics',
        'templates/hr': 'Human resources', 'templates/medical-profile': 'Health profile',
        toolbar: 'Desktop toolbar', expand: 'Expand navigation', collapse: 'Collapse navigation', workspace: 'Workspace',
        navigation: 'Workspace navigation', quickNavigation: 'Quick navigation', spaces: 'Workspace',
        dark: 'Switch to dark mode', light: 'Switch to light mode', native: 'Desktop sessions and plugins', unavailable: 'Workspace navigation could not load',
        loading: 'Opening workspace…'
      }
    }

    function WorkspaceChromeMount({ navigation, shortcuts, t }) {
      const state = React.useSyncExternalStore(navigation.subscribe, navigation.snapshot)
      const { workspacePath, workspaceNative } = state
      const [result, setResult] = React.useState(null)
      React.useEffect(() => {
        let active = true
        import('/desktop-workspace/workspace-chrome.js').then(module => {
          if (active) setResult({ Chrome: module.createWorkspaceChrome(React, { Tooltip }) })
        }).catch(error => {
          console.error('[desktop-workspace] Loading navigation failed', error)
          if (active) setResult({ failed: true })
        })
        return () => { active = false }
      }, [])
      if (!workspacePath) return null
      if (!result || result.failed) {
        return React.createElement('div', { className: 'dshWorkspaceStartup' },
          React.createElement('p', { role: result?.failed ? 'alert' : 'status' }, t(result?.failed ? 'unavailable' : 'loading')),
          result?.failed && React.createElement(Button, { type: 'button', onClick: navigation.openDesktop }, t('native')))
      }
      return React.createElement(result.Chrome, {
        path: workspacePath.split(/[?#]/u, 1)[0], native: workspaceNative === true, navigation, shortcuts, t
      })
    }

    function PrimaryNavigation({ wide, renderAction, panels, selectPanel, renderPanelIcon, renderFactorySlot, navigation, botNavigation, t }) {
      const panelIcon = id => typeof renderFactorySlot === 'function'
        ? renderFactorySlot('sidebar.panel.icon', { id, size: wide ? 16 : 18, active: false })
        : renderPanelIcon(id)
      React.useLayoutEffect(() => {
        navigation.setWorkspacePanelSource?.(panels, id => typeof renderFactorySlot === 'function'
          ? renderFactorySlot('sidebar.panel.icon', { id, size: 16, active: false })
          : renderPanelIcon(id), selectPanel)
      }, [navigation, panels, renderFactorySlot, renderPanelIcon, selectPanel])
      const state = React.useSyncExternalStore(navigation.subscribe, navigation.snapshot)
      const { entry: botEntry, action: botAction } = useBotReturn(botNavigation)
      const botSurface = botAction ?? EMPTY_BOT_SOURCE
      const botMode = React.useSyncExternalStore(botSurface.subscribe, botSurface.snapshot)
      const botVisible = Boolean(botEntry && botAction && botMode === 'agent')
      const [menuOpen, setMenuOpen] = React.useState(false)
      const [nativeMenuOpen, setNativeMenuOpen] = React.useState(false)
      const pendingMenu = React.useRef(null)
      const [order, setOrder] = React.useState(readNavigationOrder)
      const [sorting, setSorting] = React.useState(null)
      React.useLayoutEffect(() => {
        if (botVisible) return botNavigation.hideFooter(botEntry)
      }, [botNavigation, botEntry, botVisible])
      React.useEffect(() => { setMenuOpen(false); setSorting(null) }, [state.epoch, state.connected])
      React.useEffect(() => { setMenuOpen(false) }, [wide])
      React.useEffect(() => () => { pendingMenu.current = null }, [])
      React.useEffect(() => {
        if (!menuOpen) return
        // Electron's embedded Chat view takes focus without an iframe in this document.
        // Menu already handles outside pointer clicks in the Harness document.
        const close = () => setMenuOpen(false)
        window.addEventListener('blur', close)
        return () => window.removeEventListener('blur', close)
      }, [menuOpen])
      const entries = state.connected ? state.navigation?.entries || [] : []
      const activeId = state.mode === 'chat' ? entries.find(entry => entry.active)?.id : undefined
      const plugins = panels.find(panel => panel.id === 'plugins')
      const morePanels = panels.filter(panel => panel.id !== 'plugins')
      const items = orderNavigationItems([
        ...entries.map(entry => ({ id: `web:${entry.id}`, label: entry.label, icon: React.createElement(NavigationIcon, { id: entry.id }) })),
        ...morePanels.map(panel => ({ id: `local:${panel.id}`, label: panel.label, icon: panelIcon(panel.id) })),
        ...(botVisible ? [{ id: BOT_RETURN_ID, label: t('multiAgentCollaboration'), icon: React.createElement(IconUsersOutlineRegular, { size: wide ? 16 : 18 }) }] : [])
      ], order)
      const visible = items.slice(0, VISIBLE_NAVIGATION_COUNT)
      const overflow = items.slice(VISIBLE_NAVIGATION_COUNT)
      const selectedId = activeId ? `web:${activeId}` : state.mode === 'work' && state.activePanelId ? `local:${state.activePanelId}` : undefined
      const openItem = id => {
        setMenuOpen(false)
        if (id === BOT_RETURN_ID) botAction?.open()
        else if (id.startsWith('web:')) void navigation.openPage(id.slice(4))
        else { navigation.select('work'); selectPanel(id.slice(6)) }
      }
      const menuItems = [...overflow, { id: 'reorder', label: t('reorderNavigation'), icon: React.createElement(NavigationIcon, { id: 'reorder' }) }]
      const selectMenuItem = id => {
        if (id === 'reorder') { setMenuOpen(false); setSorting({}) } else openItem(id)
      }
      const popupSidebarMenu = !wide && state.mode === 'chat' && state.connected && window.dshEnterpriseChat?.popupSidebarMenu
      const toggleMore = async () => {
        if (!popupSidebarMenu) { setMenuOpen(open => !open); return }
        const anchor = collapsedNavigationAnchor()
        if (!anchor || pendingMenu.current) return
        const request = { x: anchor.right + 4, y: anchor.top, labels: menuItems.map(item => item.label) }
        pendingMenu.current = request
        setNativeMenuOpen(true)
        try {
          const index = await popupSidebarMenu(request)
          const current = navigation.snapshot()
          if (pendingMenu.current === request && current.epoch === state.epoch && current.mode === 'chat' && current.connected && index !== null) {
            const item = menuItems[index]
            if (item) selectMenuItem(item.id)
          }
        } catch (error) {
          console.warn('[desktop-navigation] Could not open the sidebar menu', error)
        } finally {
          if (pendingMenu.current === request) {
            pendingMenu.current = null
            setNativeMenuOpen(false)
          }
        }
      }
      return React.createElement('nav', { className: 'dshPrimaryNavigation', 'data-wide': wide, 'aria-label': t('navigation') },
        plugins && renderAction({ id: plugins.id, label: plugins.label, icon: panelIcon(plugins.id), active: state.mode === 'work' && state.activePanelId === plugins.id, onClick: () => { setMenuOpen(false); navigation.select('work'); selectPanel(plugins.id) } }),
        visible.map(item => React.createElement(React.Fragment, { key: item.id }, renderAction({ ...item, active: item.id === selectedId, onClick: () => openItem(item.id) }))),
        items.length > 0 && React.createElement(Menu, {
          open: !popupSidebarMenu && menuOpen, onClose: () => setMenuOpen(false), items: menuItems, autoFocus: true, dense: true,
          portal: !wide, side: wide ? 'bottom' : 'right', getAnchorRect: wide ? undefined : collapsedNavigationAnchor,
          className: 'dshNavigationMenu', listClassName: wide ? 'dshNavigationMenuList' : 'dshNavigationFlyout',
          selectedId,
          onSelect: selectMenuItem,
          anchor: renderAction({ id: 'more', label: t('moreNavigation'), icon: React.createElement(NavigationIcon, { id: 'more' }), active: overflow.some(item => item.id === selectedId), expanded: menuOpen || nativeMenuOpen, onClick: toggleMore })
        }),
        sorting && React.createElement(NavigationOrderDialog, { items, order, t, onClose: () => setSorting(null), onSave: next => { setOrder(next); setSorting(null) } }))
    }
    // Work overlays use viewport coordinates. Isolate stacking while keeping
    // their fixed-position containing block attached to the viewport.
    function installDesktopModes(ctx, services) {
      const navigation = createChatNavigation(ctx)
      const botNavigation = createBotNavigation(ctx.slots)
      const workspaceEnabled = Boolean(navigation.snapshot().workspacePath)
      if (workspaceEnabled) {
        ctx.effect(() => ctx.locale.register(WORKSPACE_CHROME_NS, WORKSPACE_CHROME_COPY))
        ctx.slots.inject('shell.overlay', () => ctx.slots.register({
          name: 'shell.overlay', id: 'desktop-workspace-chrome', locale: WORKSPACE_CHROME_NS,
          inject: () => ({
            navigation, shortcuts: ctx.get?.('shortcuts'),
            t: ctx.locale.bind(WORKSPACE_CHROME_NS)
          })
        }, WorkspaceChromeMount))
      }
      ctx.effect(() => () => navigation.deletion.dispose())
      ctx.effect(() => ctx.locale.register(MODES_NS, MODES_COPY), 'desktop: Chat and Work locale')
      ctx.effect(() => ctx.locale.register(BOT_SIDEBAR_NS, BOT_SIDEBAR_COPY))
      ctx.effect(() => ctx.locale.register(CLOUD_DELETE_NS, CLOUD_DELETE_COPY))
      ctx.slots.inject('shell.overlay', () => ctx.slots.register({
        name: 'shell.overlay', id: 'desktop-cloud-chat-delete-dialog', locale: CLOUD_DELETE_NS,
        inject: () => ({ deletion: navigation.deletion, t: ctx.locale.bind(CLOUD_DELETE_NS) })
      }, DeleteSessionDialog))
      if (typeof window.dshDesktop?.restartHarness === 'function') {
        ctx.slots.inject('shell.overlay', () => ctx.slots.register({
          name: 'shell.overlay', id: 'desktop-bot-sidebar-back', locale: MODES_NS,
          inject: () => ({ botNavigation, botText: ctx.locale.bind('ds-bot') })
        }, BotSidebarBack))
      }
      ctx.effect(() => {
        const style = document.createElement('style')
        style.dataset.plugin = 'dsh-desktop-client-ui'
        style.textContent = `
          .dshPrimaryNavigation{display:flex;flex-direction:column;flex:none;gap:4px;padding:0 0 12px}
          .dshPrimaryNavigation[data-wide=false]{gap:12px}
          .dshBotSidebarBack{display:inline-flex;align-items:center;justify-content:center;gap:4px;flex:none;padding:4px 6px;border:0;border-radius:6px;background:transparent;color:var(--dsw-alias-label-secondary);font:inherit;font-size:13px;cursor:pointer;-webkit-app-region:no-drag}
          .dshBotSidebarBack:hover{color:var(--dsw-alias-label-primary);background:var(--dsw-alias-interactive-bg-hover)}
          .bt-rail-top .dshBotSidebarBack{width:36px;height:36px;border-radius:var(--dsw-radius-md)}
          .dshBotSidebarBack:focus-visible{outline:2px solid var(--dsw-alias-state-business-primary);outline-offset:1px}
          .bt-side-top span.bt-brand:has(>.dshBotSidebarTitle)>span:first-child:not([class]){display:none}
          .dshBotSidebarTitle{min-width:0;overflow:hidden;text-overflow:ellipsis;font-size:14px}
          .bt-account-menu>[data-dsh-bot-menu-hidden]{display:none!important}
          .dshNavigationMenu{display:flex;flex-direction:column;position:relative;width:100%}.dshNavigationMenu .dshNavigationMenuList{width:100%;min-width:0;max-width:100%;box-sizing:border-box}
          .dshNavigationOrderList{list-style:none;margin:0;padding:0;max-height:55vh;overflow:auto}
          .dshNavigationOrderList li{display:flex;align-items:center;gap:8px;padding:8px;border:1px solid transparent;border-radius:8px;cursor:grab;color:var(--dsw-alias-label-primary);background:var(--dsw-alias-bg-layer-2)}
          .dshNavigationOrderList li+li{margin-top:4px}
          .dshNavigationOrderList li[data-drop-target=true]{border-color:var(--dsw-alias-state-business-primary);background:var(--dsw-alias-interactive-bg-hover)}
          .dshNavigationOrderLabel{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
          .dshNavigationOrderGrip,.dshNavigationOrderPlacement{color:var(--dsw-alias-label-secondary);font-size:12px;flex:none}
          .dshModes{grid-column:2 / -1;min-width:0;min-height:0;width:100%;height:100%;display:flex;flex-direction:column;background:var(--dsw-alias-bg-base);color:var(--dsw-alias-label-primary)}
          .dshModes{--dsh-mode-header-height:56px}
          .dshModesHeader{height:var(--dsh-mode-header-height);flex:none;display:flex;align-items:center;justify-content:center}
          html[data-platform=darwin] .dshModesHeader{-webkit-app-region:drag}
          .dshModesTabs{display:flex;padding:3px;border-radius:24px;background:var(--dsw-alias-bg-layer-2);-webkit-app-region:no-drag}
          html[data-platform=darwin] body[data-dsh-desktop-ui=dsh] .dshModesHeader + .dshWorkContent [data-sidebar-right-expand] {
            position: fixed;
            inset-block-start: 14px;
            inset-inline-end: 12px;
            z-index: 2;
            min-block-size: 24px;
            -webkit-app-region: no-drag;
          }
          .dshModesTabs button{font:inherit;font-size:13px;min-width:96px;height:30px;padding:0 20px;border:0;border-radius:20px;background:transparent;color:var(--dsw-alias-label-secondary);cursor:pointer;-webkit-app-region:no-drag}
          .dshModesTabs button[aria-selected=true]{background:var(--dsw-alias-interactive-bg-hover-solid);color:var(--dsw-alias-label-primary)}
          .dshModes button:focus-visible{outline:2px solid var(--dsw-alias-state-business-primary);outline-offset:2px}
          .dshModeBody{flex:1;min-height:0;display:flex;flex-direction:column;position:relative}.dshModeBody[hidden]{display:none}
          [style*="--dsh-sidebar-overlay-offset:"] { translate: var(--dsh-sidebar-overlay-offset) var(--dsh-sidebar-overlay-offset-y, 0px); }
          body[data-dsh-desktop-ui="dsh"] [role="tooltip"][data-side] {
            --dsw-alias-tooltip-bg: var(--dsw-alias-bg-layer-1);
            --dsw-alias-tooltip-key-bg: var(--dsw-alias-bg-layer-2);
            color: var(--dsw-alias-label-primary);
            box-shadow: inset 0 0 0 1px var(--dsw-alias-border-l2), var(--dsw-elevation-panel);
          }
          /* Harness compact row previews default to white text on a fixed dark surface.
             Include the bundled variant, which may not carry the patched marker. */
          body[data-dsh-desktop-ui="dsh"] > :is([data-dsh-hover-card], [style*="--dsh-hover-preview-fade:"]):is([role="button"], :has(> .YDXeBa_hoverContent)) {
            --dsw-hovercard-bg: var(--dsw-alias-bg-layer-1);
            box-shadow: inset 0 0 0 1px var(--dsw-alias-border-l2), var(--dsw-elevation-panel);
            color: var(--dsw-alias-label-primary);
          }
          body[data-dsh-desktop-ui="dsh"] > :is([data-dsh-hover-card], [style*="--dsh-hover-preview-fade:"]) .YDXeBa_hoverTitle,
          body[data-dsh-desktop-ui="dsh"] > :is([data-dsh-hover-card], [style*="--dsh-hover-preview-fade:"])[role="button"] > span:only-child {
            color: var(--dsw-alias-label-primary);
          }
          body[data-dsh-desktop-ui="dsh"] > :is([data-dsh-hover-card], [style*="--dsh-hover-preview-fade:"]) :is(.YDXeBa_hoverPath, .YDXeBa_hoverTime, .YDXeBa_hoverStatus) {
            color: var(--dsw-alias-label-secondary);
          }
          .dshWorkContent{display:grid;grid-template:minmax(0,1fr) / minmax(0,1fr) 0px;isolation:isolate}.dshWorkContent[hidden]{display:none}
          .dshWorkContent>.pI_x6G_handle[data-side=rightbar]{grid-area:auto;right:calc(var(--dsh-work-rightbar-width) - 4px);margin-left:0}
          .dshModesHeader + .dshWorkContent > [data-rightbar-col] { margin-block-start: calc(-1 * var(--dsh-mode-header-height)); }
          .dshModesHeader + .dshWorkContent > .pI_x6G_handle[data-side=rightbar] { top: calc(-1 * var(--dsh-mode-header-height)); }
          body:not([data-dsh-workspace-scene=chat]) .dshWorkContent [data-sidebar-right-panel] { overflow: visible; }
          body:not([data-dsh-workspace-scene=chat]) .dshWorkContent [data-sidebar-right-panel] :is([data-dockkit-host="dock"][data-dockkit-column="0"], [data-dockkit-empty]) {
            box-shadow: -3px 0 10px rgb(0 0 0 / 0.08), -12px 0 30px -10px rgb(0 0 0 / 0.16);
            border-start-start-radius: var(--dsk-card-radius);
            border-end-start-radius: var(--dsk-card-radius);
          }
          body:not([data-dsh-workspace-scene=chat]) .dshWorkContent [data-sidebar-right-panel] [data-dockkit-host="dock"][data-dockkit-column="0"] > [data-dockkit-pane] {
            border-inline-start: 0;
            border-start-start-radius: inherit;
            border-end-start-radius: inherit;
          }
          html[data-platform="darwin"] .dshWorkContent [data-sidebar-right-panel] :is([data-dockkit-host="dock"], [data-dockkit-empty]),
          html[data-platform="darwin"] .dshWorkContent > .pI_x6G_handle[data-side=rightbar] { -webkit-app-region: no-drag; }
          @media (prefers-reduced-motion: no-preference) {
            body:not([data-dsh-workspace-scene=chat]) .dshWorkContent [data-sidebar-right-panel] :is([data-dockkit-host="dock"], [data-dockkit-empty], [data-dockkit-divider]) {
              transition: transform 220ms cubic-bezier(.25,.75,.25,1), visibility 0s linear 220ms;
            }
            body:not([data-dsh-workspace-scene=chat]) .dshWorkContent [data-sidebar-right-panel][data-sidebar-right-open] :is([data-dockkit-host="dock"], [data-dockkit-empty], [data-dockkit-divider]) { transition-delay: 0s; }
            @starting-style {
              body:not([data-dsh-workspace-scene=chat]) .dshWorkContent [data-sidebar-right-panel][data-sidebar-right-open] :is([data-dockkit-host="dock"], [data-dockkit-empty], [data-dockkit-divider]) {
                transform: translateX(calc(var(--dsh-sidebar-width) + 24px));
              }
            }
            body:not([data-dsh-workspace-scene=chat]) .dshWorkContent [data-sidebar-right-panel]:not([data-sidebar-right-open]) :is([data-dockkit-host="dock"], [data-dockkit-empty], [data-dockkit-divider]) {
              transform: translateX(calc(var(--dsh-sidebar-width) + 24px));
            }
          }
          .dshWorkContent[data-reveal-controls=true]:not([hidden]) [data-dsh-hero-controls]{clip-path:inset(-8px -8px -8px -8px);transition:clip-path 180ms cubic-bezier(.23,1,.32,1)}
          @starting-style{.dshWorkContent[data-reveal-controls=true]:not([hidden]) [data-dsh-hero-controls]{clip-path:inset(-8px 100% -8px -8px)}}
          @media(prefers-reduced-motion:reduce){.dshWorkContent[data-reveal-controls=true] [data-dsh-hero-controls]{transition:none;clip-path:none}}
          .dshSharedCollection{min-width:0}
          .dshRecentHistory{margin-top:12px;min-width:0}
          .dshHistoryHeading{display:flex;align-items:center;justify-content:space-between;padding:4px 8px 12px;color:var(--dsw-alias-label-secondary);font-size:13px}
          .dshCloudHistoryRow{display:flex;align-items:center;min-width:0}
          .dshCloudHistoryRow>.dshHistoryRow{flex:1;min-width:0}
          .dshCloudHistoryActions{border:0;border-radius:6px;background:transparent;color:var(--dsw-alias-label-secondary);width:28px;height:28px;cursor:pointer;font:inherit}
          .dshCloudHistoryActions:hover,.dshCloudHistoryActions[aria-expanded=true]{background:var(--dsw-alias-interactive-bg-hover)}
          .dshHistoryRow{box-sizing:border-box;display:flex;align-items:center;gap:6px;width:100%;height:32px;margin-bottom:2px;padding:0 8px 0 28px;border:0;border-radius:8px;background:transparent;color:var(--dsw-alias-label-primary);font:inherit;text-align:left;cursor:pointer}
          .dshHistoryRow:hover,.dshHistoryRow[aria-current=page]{background:var(--dsw-alias-interactive-bg-hover)}
          .dshHistoryRow span{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.dshHistoryRow time{color:var(--dsw-alias-label-tertiary);font-size:10px;white-space:nowrap}
          .dshHistoryRow:is(:hover,:focus-visible) span{text-overflow:clip}.dshHistoryRow:is(:hover,:focus-visible) time{display:none}
          .dshHistoryNotice{padding:8px;font:inherit;font-size:12px;color:var(--dsw-alias-label-secondary);background:transparent;border:0;text-align:left}.dshHistoryNotice:is(button){cursor:pointer}
          .dshSharedCollection button:focus-visible{outline:2px solid var(--dsw-alias-state-business-primary);outline-offset:-2px}
          .dshChatSignInDescription{margin:0;font-size:14px;line-height:1.6;color:var(--dsw-alias-label-secondary)}
          .dshChatSignInActions{display:flex;flex-wrap:wrap;justify-content:flex-end;gap:8px}
          .dshChatStatus{margin:auto;text-align:center;font-size:14px;color:var(--dsw-alias-label-secondary)}
          .dshChatStatus button{font:inherit;color:inherit;background:var(--dsw-alias-bg-layer-2);border:1px solid var(--dsw-alias-border-l2);border-radius:8px;padding:8px 16px;cursor:pointer}
          .dshHostedAppHeader{display:flex;align-items:center;flex-wrap:wrap;gap:12px;min-block-size:var(--dsh-workspace-bar);box-sizing:border-box;padding:8px 16px;padding-inline-start:calc(16px + var(--dsh-hosted-start-offset, 0px));border-bottom:1px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);-webkit-app-region:drag}
          .dshHostedAppHeader > *{-webkit-app-region:no-drag}
          .dshHostedAppBack{display:inline-flex;align-items:center;gap:4px;padding:4px 0;border:0;background:transparent;color:var(--dsw-alias-label-primary);font:inherit;font-weight:bold;font-size:var(--dsh-module-title);cursor:pointer}
          .dshHostedAppBack:hover{color:var(--dsw-alias-label-primary)}
          .dshHostedAppBack:focus-visible{outline:2px solid var(--dsw-alias-state-business-primary);outline-offset:3px;border-radius:4px}
          .dshHostedAppBack:disabled{cursor:default;opacity:.6}
          html[data-platform=darwin]:not([data-fullscreen=true]) body[data-dsh-workspace-nav-density=compact] .dshHostedAppHeader{padding-inline-start:calc(var(--dsh-workspace-compact-nav-width) - 28px)}
        `
        document.head.appendChild(style)
        return () => style.remove()
      })
      ctx.slots.inject('sidebar.primaryNavigation', () => ctx.slots.register({ name: 'sidebar.primaryNavigation', id: 'desktop-primary-navigation', inject: () => ({ navigation, botNavigation, t: ctx.locale.bind(MODES_NS) }) }, PrimaryNavigation))
      ctx.slots.inject('sidebar.session.action', () => ctx.slots.register({ name: 'sidebar.session.action', id: 'desktop-chat-session-action', inject: () => ({ navigation, t: ctx.locale.bind(MODES_NS) }) }, ChatSessionAction))
      ctx.slots.inject('sidebar.quickSwitcher', () => ctx.slots.register({
        name: 'sidebar.quickSwitcher', id: 'desktop-chat-search', priority: 10, locale: MODES_NS
      }, ChatSidebarSearch))
      ctx.slots.inject('conversation.chat.turnTail', () => ctx.slots.register({
        name: 'conversation.chat.turnTail', id: 'desktop-work-thinking',
        inject: () => ({ navigation, t: ctx.locale.bind(MODES_NS) })
      }, WorkThinkingStatus))
      ctx.slots.inject('conversation.input.activity', () => ctx.slots.register({
        name: 'conversation.input.activity', id: 'desktop-work-composer-decoration', priority: -10, inject: () => ({ navigation })
      }, WorkComposerDecoration))
      ctx.slots.inject('conversation.input.model', () => ctx.slots.register({
        name: 'conversation.input.model', id: 'desktop-work-model-picker', priority: 10,
        inject: () => ({ navigation, t: ctx.locale.bind(MODES_NS) })
      }, WorkModelPickerSeat))
      ctx.slots.inject('sidebar.workspaces.title', () => ctx.slots.register({ name: 'sidebar.workspaces.title', inject: () => ({ t: ctx.locale.bind(MODES_NS) }) }, ({ flat, t }) => t(flat ? 'all' : 'projects')))
      ctx.slots.inject('desktop.mode.content', () => ctx.slots.register({ name: 'desktop.mode.content', id: 'desktop-chat-work', inject: () => ({ navigation, t: ctx.locale.bind(MODES_NS), locale: ctx.locale, slots: ctx.slots, shortcuts: ctx.get?.('shortcuts'), botSidebarText: ctx.locale.bind(BOT_SIDEBAR_NS) }) }, DesktopModeSeat))
      ctx.slots.inject('sidebar.workspaces.collection', () => ctx.slots.register({ name: 'sidebar.workspaces.collection', id: 'desktop-shared-collection', inject: () => ({ navigation, botNavigation, t: ctx.locale.bind(MODES_NS), deleteText: ctx.locale.bind(CLOUD_DELETE_NS) }) }, SharedCollection))
      return navigation
    }

    const RESOURCE_NS = 'desktop-work-resources'
    const RESOURCE_COPY = {
      zh: { tools: '工具', toolsHint: '选择本次任务使用的工具', skills: '技能', skillsHint: '选择本次任务使用的技能', knowledge: '知识空间', knowledgeHint: '选择本次任务检索的知识空间', search: '搜索知识空间', empty: '暂无可用知识空间', noMatch: '没有匹配的知识空间', loading: '正在加载知识空间…', retry: '重试', cancel: '取消', confirm: '确认添加', close: '关闭', remove: '移除', department: '部门知识空间', mine: '我创建的', joined: '我加入的', selectKnowledge: '选择知识空间', modified: '修改时间', selected: '已选 {count} 个知识空间', limit: '最多选择 50 个空间' },
      en: { tools: 'Tools', toolsHint: 'Choose tools for this task', skills: 'Skills', skillsHint: 'Choose a skill for this task', knowledge: 'Knowledge spaces', knowledgeHint: 'Choose knowledge spaces to search in this task', search: 'Search knowledge spaces', empty: 'No knowledge spaces available', noMatch: 'No matching knowledge spaces', loading: 'Loading knowledge spaces…', retry: 'Retry', cancel: 'Cancel', confirm: 'Add selected', close: 'Close', remove: 'Remove', department: 'Department spaces', mine: 'Created by me', joined: 'Joined spaces', selectKnowledge: 'Select knowledge spaces', modified: 'Modified', selected: '{count} knowledge spaces selected', limit: 'Select up to 50 spaces' }
    }
    async function workResourceRequest(operation, sessionId, spaceIds, signal) {
      const response = await fetch('/api/enterprise.work-resources', {
        method: 'POST', headers: { 'content-type': 'application/json' }, signal,
        body: JSON.stringify({ operation, sessionId, ...(spaceIds === undefined ? {} : { spaceIds }) })
      })
      const result = await response.json().catch(() => ({ error: `Knowledge service unavailable (${response.status})` }))
      if (!response.ok) throw new Error(result.error || `Knowledge request failed (${response.status})`)
      return result
    }
    async function workSkillRequest(body, signal) {
      const response = await fetch('/api/enterprise.work-skills', {
        method: 'POST', headers: { 'content-type': 'application/json' }, signal, body: JSON.stringify(body)
      })
      const data = await response.json()
      if (!response.ok) throw new Error(data.error || 'Skill request failed.')
      return data
    }
    async function workToolRequest(body, signal) {
      const response = await fetch('/api/enterprise.work-tools', {
        method: 'POST', headers: { 'content-type': 'application/json' }, signal, body: JSON.stringify(body)
      })
      const result = await response.json()
      if (!response.ok) throw new Error(result.error || 'Tool request failed.')
      return result
    }
    const TOOL_REFERENCE_SOURCE = 'desktop-tool'
    const validToolLabel = label => typeof label === 'string' && label.trim().length > 0 && !/[\u0000-\u001f\u007f]/u.test(label)
    const decodeToolReference = ref => {
      const tool = JSON.parse(ref)
      if (!tool || !/^mcp__bisheng__bisheng_tool_[1-9][0-9]*$/.test(tool.name) || !validToolLabel(tool.label) || typeof tool.connectionKey !== 'string' || !tool.connectionKey) throw new Error('Invalid tool reference.')
      return tool
    }
    const toolReferenceSource = {
      trigger: '/', name: TOOL_REFERENCE_SOURCE, candidates: async () => [], onPick: () => undefined, openReference: () => false,
      codec: {
        clipboardText: ref => `/${decodeToolReference(ref).label}`,
        serialize: async (ref, signal) => {
          const tool = decodeToolReference(ref)
          await workToolRequest({ operation: 'validate', names: [tool.name], connectionKey: tool.connectionKey }, signal)
          return ` [Selected tool: ${tool.name}; label: ${JSON.stringify(tool.label)}] `
        }
      }
    }
    // Persist the selection's label with its model identity. Transcript rendering
    // reads this snapshot, so account changes and catalog renames preserve history.
    const workToolMessageRule = {
      id: TOOL_REFERENCE_SOURCE, order: 20,
      match(text, from) {
        const pattern = /\[Selected tool: (mcp__bisheng__bisheng_tool_[1-9][0-9]*)(?:; label: ("(?:[^"\\\r\n]|\\.)*"))?\]/gu
        pattern.lastIndex = from
        for (let match = pattern.exec(text); match; match = pattern.exec(text)) {
          let label
          if (match[2] !== undefined) {
            try { label = JSON.parse(match[2]) } catch { continue }
            if (!validToolLabel(label)) continue
          }
          return { id: TOOL_REFERENCE_SOURCE, start: match.index, end: pattern.lastIndex, data: { name: match[1], ...(label === undefined ? {} : { label }) } }
        }
      }
    }
    function WorkToolMessage({ node, t }) {
      // Legacy messages carry only an ID. A neutral label keeps their meaning
      // without resolving that ID against a different enterprise account.
      const label = node.data.label ?? t('selectedTool')
      return React.createElement('span', { className: 'dshWorkToolReference', title: label },
        React.createElement(NavigationIcon, { id: 'tools', size: 14 }), label)
    }
    function installWorkToolMessages(ctx) {
      const ns = 'desktop.toolMessage'
      ctx.effect(() => ctx.locale.register(ns, { zh: { selectedTool: '已选工具' }, en: { selectedTool: 'Selected tool' } }), 'desktop tool message locale')
      ctx.effect(() => ctx.uiConversation.userText.register(workToolMessageRule), 'desktop tool message rule')
      ctx.slots.inject('conversation.user.text.node', () => ctx.slots.register({
        name: 'conversation.user.text.node', key: TOOL_REFERENCE_SOURCE, priority: 100,
        inject: () => ({ t: ctx.locale.bind(ns) })
      }, WorkToolMessage))
      ctx.effect(() => {
        const style = document.createElement('style')
        style.dataset.plugin = 'dsh-desktop-tool-message'
        style.textContent = '.dshWorkToolReference{color:var(--dsw-alias-state-business-primary);overflow-wrap:anywhere}.dshWorkToolReference svg{vertical-align:text-bottom;margin-inline-end:4px}'
        document.head.appendChild(style)
        return () => style.remove()
      })
    }
    const SKILL_REFERENCE_SOURCE = 'desktop-skill'
    const decodeSkillReference = ref => {
      const value = JSON.parse(ref)
      if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value.name) || typeof value.label !== 'string') throw new Error('Invalid skill reference.')
      return value
    }
    const skillReferenceSource = {
      trigger: '/', name: SKILL_REFERENCE_SOURCE, candidates: async () => [], onPick: () => undefined, openReference: () => false,
      codec: {
        clipboardText: ref => `/${decodeSkillReference(ref).label}`,
        serialize: async (ref, signal) => {
          const skill = decodeSkillReference(ref)
          if (skill.enterprise) await workSkillRequest({ operation: 'validate', names: [skill.name] }, signal)
          return ` /${skill.name} `
        }
      }
    }
    const KNOWLEDGE_REFERENCE_SOURCE = 'desktop-knowledge'

    // The editor owns the draft selection. Retrieval scope is committed before
    // submission, so clearing a sent draft leaves the running task's scope intact.
    function createWorkKnowledgeComposer({ inputFor, ensureSession, request }) {
      const used = new WeakSet()
      const decode = ref => {
        const space = JSON.parse(ref)
        if (!Number.isSafeInteger(space.id) || space.id <= 0 || typeof space.name !== 'string') throw new Error('Invalid knowledge reference.')
        return space
      }
      const read = sessionId => inputFor(sessionId).input.state.getSnapshot().occurrences
        .filter(item => item.source === KNOWLEDGE_REFERENCE_SOURCE).map(item => decode(item.ref))
      const update = (sessionId, spaces, captureInsertion) => {
        const { input, scope } = inputFor(sessionId)
        if (!['plain', 'claimed'].includes(input.state.getSnapshot().phase)) throw new Error('Wait for the current submission to finish, then choose knowledge spaces.')
        const wanted = new Set(spaces.map(space => space.id))
        const snapshot = input.state.getSnapshot()
        let shift = 0
        const removed = []
        for (const item of snapshot.occurrences) {
          if (item.source === KNOWLEDGE_REFERENCE_SOURCE && !wanted.has(decode(item.ref).id)) removed.push(item.offset - shift)
          shift += item.length - 1
        }
        for (const start of removed.reverse()) {
          const state = input.state.getSnapshot()
          if (!scope.bail(scope, 'slash/input-insert-text', { text: '', span: { start, end: start + 1, draftRev: state.draftRev } })) throw new Error('Knowledge selection changed. Please try again.')
        }
        const present = new Set(read(sessionId).map(space => space.id))
        for (const space of spaces) {
          if (present.has(space.id)) continue
          const ref = JSON.stringify({ id: space.id, name: space.name })
          if (!input.insertReference({ source: KNOWLEDGE_REFERENCE_SOURCE, appearance: 'folder', ref, label: space.name, clipboardText: `@${space.name}` }, captureInsertion())) throw new Error('Knowledge selection changed. Please try again.')
          present.add(space.id)
        }
        used.add(inputFor(sessionId).input)
      }
      const source = {
        trigger: '@', name: KNOWLEDGE_REFERENCE_SOURCE,
        candidates: async () => [],
        onPick: () => undefined,
        openReference: () => false,
        codec: { clipboardText: ref => `@${decode(ref).name}`, serialize: async ref => `@${decode(ref).name}` },
      }
      const catalogFor = async (sessionId, signal) => {
        const { input } = inputFor(sessionId)
        const catalog = await request('catalog', sessionId, undefined, signal)
        signal?.throwIfAborted()
        if (inputFor(sessionId).input !== input) throw new Error('Work task changed.')
        return catalog.spaces
      }
      const refresh = async (sessionId, signal) => {
        if (read(sessionId).length === 0) return
        const spaces = await catalogFor(sessionId, signal)
        const { input } = inputFor(sessionId)
        if (['plain', 'claimed'].includes(input.state.getSnapshot().phase)) {
          const allowed = new Set(spaces.map(space => space.id))
          const current = read(sessionId)
          const retained = current.filter(space => allowed.has(space.id))
          if (retained.length < current.length) update(sessionId, retained)
        }
      }
      const choose = async (sessionId, ids, captureInsertion, signal) => {
        const spaces = await catalogFor(sessionId, signal)
        update(sessionId, spaces.filter(space => ids.includes(space.id)), captureInsertion)
      }
      const prepare = async ({ sessionId, references, signal, command }) => {
        // Goal control commands keep the active objective's retrieval scope.
        if (command && (command.name !== 'goal' || !command.args.trim() || /^(?:clear|pause|resume|edit)$/i.test(command.args.trim()))) return
        signal.throwIfAborted()
        const ids = [...new Set(references.filter(item => item.source === KNOWLEDGE_REFERENCE_SOURCE).map(item => decode(item.ref).id))]
        if (!ids.length && !used.has(inputFor(sessionId).input)) return
        await ensureSession(sessionId, signal)
        await request('select', sessionId, ids, signal)
        used.add(inputFor(sessionId).input)
      }
      return { read, update, source, prepare, refresh, choose, state: sessionId => inputFor(sessionId).input.state }
    }

    function WorkResourceAccessory({ sessionId, controls, t, inputActions, knowledge }) {
      const [open, setOpen] = React.useState(false)
      const [spaces, setSpaces] = React.useState([])
      const [draft, setDraft] = React.useState([])
      const [keyword, setKeyword] = React.useState('')
      const [loading, setLoading] = React.useState(false)
      const [saving, setSaving] = React.useState(false)
      const [error, setError] = React.useState('')
      const [accessError, setAccessError] = React.useState('')
      const [revision, retry] = React.useReducer(value => value + 1, 0)
      React.useEffect(() => {
        let pending
        let signature
        const refresh = () => {
          pending?.abort()
          const abort = new AbortController()
          pending = abort
          knowledge.refresh(sessionId, abort.signal)
            .then(() => { if (!abort.signal.aborted) setAccessError('') })
            .catch(reason => { if (!abort.signal.aborted) setAccessError(reason.message) })
        }
        const changed = () => {
          const state = knowledge.state(sessionId).getSnapshot()
          const next = JSON.stringify([state.phase, knowledge.read(sessionId)])
          if (next === signature) return
          signature = next
          if (['plain', 'claimed'].includes(state.phase)) refresh()
        }
        const visible = () => { if (document.visibilityState === 'visible') refresh() }
        const unsubscribe = knowledge.state(sessionId).subscribe(changed)
        changed()
        window.addEventListener('focus', refresh)
        document.addEventListener('visibilitychange', visible)
        const timer = setInterval(visible, 30_000)
        return () => {
          pending?.abort(); unsubscribe(); clearInterval(timer)
          window.removeEventListener('focus', refresh)
          document.removeEventListener('visibilitychange', visible)
        }
      }, [sessionId, knowledge])
      const commitAbort = React.useRef()
      React.useEffect(() => {
        setSaving(false)
        return () => commitAbort.current?.abort()
      }, [sessionId])
      React.useEffect(() => {
        const control = { open: () => { setKeyword(''); setOpen(true) }, captureInsertion: () => inputActions.captureInsertion() }
        controls.set(sessionId, control)
        return () => { if (controls.get(sessionId) === control) controls.delete(sessionId) }
      }, [sessionId, controls, inputActions])
      React.useEffect(() => {
        if (!open) return
        const abort = new AbortController()
        setLoading(true); setError('')
        workResourceRequest('catalog', sessionId, undefined, abort.signal)
          .then(catalog => { if (!abort.signal.aborted) { setSpaces(catalog.spaces); setDraft(knowledge.read(sessionId).map(space => space.id)) } })
          .catch(reason => { if (!abort.signal.aborted) setError(reason.message) })
          .finally(() => { if (!abort.signal.aborted) setLoading(false) })
        return () => abort.abort()
      }, [open, revision, sessionId, knowledge])
      const close = () => { if (!saving) setOpen(false) }
      const commit = async ids => {
        const abort = new AbortController()
        commitAbort.current?.abort()
        commitAbort.current = abort
        setSaving(true); setError('')
        try {
          await knowledge.choose(sessionId, ids, () => inputActions.captureInsertion(), abort.signal)
          setOpen(false)
        }
        catch (reason) { if (!abort.signal.aborted) setError(reason.message) }
        finally { if (!abort.signal.aborted) setSaving(false) }
      }
      const visible = spaces.filter(space => space.name.toLowerCase().includes(keyword.trim().toLowerCase())).sort((a, b) => {
        const an = a.name.trim(), bn = b.name.trim()
        const aIsEn = an.length > 0 && an.charCodeAt(0) < 128
        const bIsEn = bn.length > 0 && bn.charCodeAt(0) < 128
        return aIsEn !== bIsEn ? (aIsEn ? -1 : 1) : an.localeCompare(bn, aIsEn ? 'en' : 'zh-Hans-u-co-pinyin', { sensitivity: 'base' })
      })
      const icon = kind => React.createElement('svg', { width: 18, height: 18, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true },
        kind === 'search' ? [React.createElement('circle', { key: 'circle', cx: 11, cy: 11, r: 8 }), React.createElement('path', { key: 'handle', d: 'm21 21-4.3-4.3' })] :
        kind === 'close' ? React.createElement('path', { d: 'm18 6-12 12M6 6l12 12' }) :
        [React.createElement('path', { key: 'left', d: 'M12 7v14m0-14C10 5 8 5 2 5v14c6 0 8 0 10 2' }), React.createElement('path', { key: 'right', d: 'M12 7c2-2 4-2 10-2v14c-6 0-8 0-10 2' })])
      return React.createElement(React.Fragment, null,
        (error || accessError) && !open && React.createElement('div', { role: 'alert', className: 'dshWorkResourceError' }, error || accessError),
        React.createElement(Modal, { open, onClose: close, title: t('selectKnowledge'), headless: true, backdropBlur: false, className: 'dshWorkKnowledgeDialog' },
          React.createElement('header', { className: 'dshWorkKnowledgeHeader' },
            React.createElement('h2', null, t('selectKnowledge')),
            React.createElement('button', { type: 'button', onClick: close, disabled: saving, 'aria-label': t('close') }, icon('close'))),
          React.createElement('div', { className: 'dshWorkKnowledgeBody' },
            React.createElement('div', { className: 'dshWorkKnowledgeSearchField' }, icon('search'),
              React.createElement('input', { className: 'dshWorkKnowledgeSearch', 'data-modal-autofocus': true, type: 'search', placeholder: t('search'), 'aria-label': t('search'), value: keyword, onChange: event => setKeyword(event.target.value) })),
            React.createElement('div', { className: 'dshWorkKnowledgeColumns' }, React.createElement('span', null, t('knowledge')), React.createElement('span', null, t('modified'))),
            React.createElement('div', { className: 'dshWorkKnowledgeList', 'aria-busy': loading },
              loading ? React.createElement('p', { role: 'status' }, t('loading')) : error ? React.createElement('div', { role: 'alert' }, error, React.createElement(Button, { onClick: retry }, t('retry'))) : visible.length === 0 ? React.createElement('p', { role: 'status' }, t(keyword ? 'noMatch' : 'empty')) :
              ['department', 'mine', 'joined'].map(group => {
                const rows = visible.filter(space => space.group === group)
                return rows.length > 0 && React.createElement('section', { key: group }, React.createElement('h3', null, t(group)), rows.map(space => {
                  const checked = draft.includes(space.id)
                  const date = space.updatedAt ? new Date(space.updatedAt) : null
                  const validDate = date && !Number.isNaN(date.getTime())
                  return React.createElement('label', { key: space.id, className: 'dshWorkKnowledgeRow', 'data-selected': checked },
                    React.createElement('input', { type: 'checkbox', checked, 'aria-label': space.name, disabled: saving || (!checked && draft.length >= 50), onChange: event => setDraft(ids => event.target.checked ? [...ids, space.id] : ids.filter(id => id !== space.id)) }),
                    React.createElement('span', { className: 'dshWorkKnowledgeIcon' }, icon('book')),
                    React.createElement('span', { className: 'dshWorkResourceName', title: space.name }, space.name),
                    React.createElement('time', { className: 'dshWorkKnowledgeModified', dateTime: validDate ? space.updatedAt : undefined }, validDate ? date.toLocaleDateString() : '—'))
                }))
              })),
            draft.length >= 50 && React.createElement('p', { role: 'status' }, t('limit'))),
          React.createElement('footer', { className: 'dshWorkKnowledgeFooter' },
            React.createElement('span', { className: 'dshWorkSelectionCount', 'aria-live': 'polite' }, t('selected', { count: draft.length })),
            React.createElement(Button, { variant: 'outline', className: 'dshWorkKnowledgeCancel', disabled: saving, onClick: close }, t('cancel')),
            React.createElement(Button, { variant: 'primary', className: 'dshWorkKnowledgeConfirm', disabled: loading || saving || Boolean(error), onClick: () => commit(draft) }, t('confirm')))))
    }

    function installWorkResources(ctx) {
      const controls = new Map()
      const ensureSession = (sessionId, signal) => ctx.sessions.using(sessionId, { source: 'workResources', signal }, async () => undefined)
      const knowledge = createWorkKnowledgeComposer({ ensureSession, request: workResourceRequest, inputFor: sessionId => {
        const scope = ctx.sessions.scope(sessionId)
        if (!scope) throw new Error('Work task changed.')
        return { scope, input: ctx.conversation.input.for(scope) }
      } })
      ctx.effect(() => ctx.inputTriggers.registerSource(knowledge.source), 'desktop knowledge references')
      ctx.effect(() => ctx.inputTriggers.registerSource(skillReferenceSource), 'desktop skill references')
      ctx.effect(() => ctx.inputTriggers.registerSource(toolReferenceSource), 'desktop tool references')
      ctx.on('conversation/input-before-submit', knowledge.prepare)
      ctx.effect(() => ctx.locale.register(RESOURCE_NS, RESOURCE_COPY), 'desktop Work resources locale')
      const t = ctx.locale.bind(RESOURCE_NS)
      const available = session => ctx.sessions.subagentAddress(session.sessionId) === undefined
      ctx.commandUi.register({ name: 'skills', label: () => t('skills'), description: () => t('skillsHint'), icon: props => React.createElement(ResourceIcon, { ...props, id: 'skills' }), available,
        ui: { kind: 'popupSelect', searchMode: 'fuzzy-label',
          options: ({ sessionId }, signal) => ctx.sessions.using(sessionId, { source: 'workSkillPicker', signal }, async () => {
            const catalog = await workSkillRequest({ operation: 'catalog' }, signal)
            const labels = new Map(catalog.skills.map(skill => [skill.name, skill.displayName]))
            const result = await ctx.remote.skills.list({ sessionId }, signal)
            if (!result.ok) throw new Error(result.error.message)
            return result.value.skills.map(skill => ({
              id: JSON.stringify({ name: skill.name, label: labels.get(skill.name) || skill.name, enterprise: labels.has(skill.name) }),
              label: labels.get(skill.name) || skill.name,
              badgeIcon: labels.has(skill.name) ? props => React.createElement(ResourceIcon, { ...props, id: 'skills', size: 12 }) : undefined,
              detail: skill.description
            }))
          }),
          onSelect: (option, { sessionId }) => {
            const scope = ctx.sessions.scope(sessionId)
            if (!scope) throw new Error('Work task changed.')
            const input = ctx.conversation.input.for(scope)
            scope.bail(scope, 'slash/input-consume-token', { guard: { kind: 'bare-token', token: '/skills' } })
            const state = input.state.getSnapshot()
            const applied = input.insertReference({ source: SKILL_REFERENCE_SOURCE, appearance: 'skill', ref: option.id, label: option.label, clipboardText: `/${option.label}` }, { start: 0, end: 0, draftRev: state.draftRev })
            if (!applied) throw new Error('Finish editing the current command, then choose a skill.')
          }
        } })
      ctx.commandUi.register({ name: 'tools', label: () => t('tools'), description: () => t('toolsHint'), icon: props => React.createElement(ResourceIcon, { ...props, id: 'tools' }), available,
        ui: { kind: 'popupSelect', searchMode: 'fuzzy-label',
          options: async (_session, signal) => {
            const catalog = await workToolRequest({ operation: 'catalog' }, signal)
            return catalog.tools.map(tool => ({ id: JSON.stringify({ name: tool.name, label: tool.label, connectionKey: catalog.connectionKey }), label: tool.label, detail: tool.description }))
          },
          onSelect: (option, { sessionId }) => {
            const scope = ctx.sessions.scope(sessionId)
            if (!scope) throw new Error('Work task changed.')
            const input = ctx.conversation.input.for(scope)
            scope.bail(scope, 'slash/input-consume-token', { guard: { kind: 'bare-token', token: '/tools' } })
            const state = input.state.getSnapshot()
            if (state.occurrences.some(item => item.source === TOOL_REFERENCE_SOURCE && decodeToolReference(item.ref).name === decodeToolReference(option.id).name)) return
            if (!input.insertReference({ source: TOOL_REFERENCE_SOURCE, appearance: 'tool', ref: option.id, label: option.label, clipboardText: `/${option.label}` }, { start: 0, end: 0, draftRev: state.draftRev })) throw new Error('Finish editing the current command, then choose a tool.')
          }
        } })
      ctx.commandUi.register({ name: 'knowledge', label: () => t('knowledge'), description: () => t('knowledgeHint'), icon: props => React.createElement(ResourceIcon, { ...props, id: 'knowledge' }), available,
        ui: { kind: 'action', run: ({ sessionId }) => controls.get(sessionId)?.open() } })
      ctx.slots.inject('conversation.input.accessory', () => ctx.slots.register({ name: 'conversation.input.accessory', id: 'desktop-work-resources', order: 20, inject: sessionId => ({ sessionId, controls, t, knowledge }) }, WorkResourceAccessory))
      ctx.effect(() => {
        if (document.getElementById('desktop-work-resources-style')) return
        const style = document.createElement('style')
        style.dataset.plugin = 'dsh-desktop-client-ui'
        style.id = 'desktop-work-resources-style'
        // Match the Chat KnowledgeSpaceDialog layout using the native Work modal's focus and dismissal handling.
        style.textContent = `
          .dshWorkKnowledgeDialog{width:min(600px,100%);max-height:100%;padding:0;gap:0;border:1px solid var(--dsw-alias-border-l2);border-radius:16px;background:var(--dsw-alias-bg-layer-2);font-size:14px;line-height:20px}
          .dshWorkKnowledgeHeader{height:56px;flex:none;display:flex;align-items:center;justify-content:space-between;padding:0 16px}
          .dshWorkKnowledgeHeader h2{margin:0;font-size:16px;line-height:24px;font-weight:600}
          .dshWorkKnowledgeHeader button{display:grid;place-items:center;width:28px;height:28px;border:0;border-radius:6px;background:transparent;color:var(--dsw-alias-label-tertiary);cursor:pointer}
          .dshWorkKnowledgeHeader button:hover{background:var(--dsw-alias-interactive-bg-hover)}
          .dshWorkKnowledgeBody{padding:0 16px;min-height:0;overflow:auto}
          .dshWorkKnowledgeSearchField{position:relative;display:flex;align-items:center;color:var(--dsw-alias-label-tertiary)}
          .dshWorkKnowledgeSearchField>svg{position:absolute;left:12px;pointer-events:none}
          .dshWorkKnowledgeSearch{box-sizing:border-box;width:100%;height:32px;padding:5px 12px 5px 36px;border:1px solid var(--dsw-alias-border-l2);border-radius:6px;background:transparent;color:var(--dsw-alias-label-primary);font:inherit}
          .dshWorkKnowledgeSearch::placeholder{color:var(--dsw-alias-label-tertiary)}
          .dshWorkKnowledgeColumns{display:flex;justify-content:space-between;margin-top:20px;padding:0 8px 10px;color:var(--dsw-alias-label-tertiary);font-size:12px;border-bottom:1px solid var(--dsw-alias-border-l2)}
          .dshWorkKnowledgeList{height:min(440px,48vh);flex:none;overflow:auto;margin-top:8px}
          .dshWorkKnowledgeList section{margin-bottom:16px}
          .dshWorkKnowledgeList h3{margin:0 0 8px;font-size:12px;line-height:20px;font-weight:400;color:var(--dsw-alias-label-tertiary)}
          .dshWorkKnowledgeRow{box-sizing:border-box;display:flex;align-items:center;gap:12px;min-height:60px;padding:12px 8px;border-radius:8px;border-bottom:1px solid var(--dsw-alias-border-l2);cursor:pointer;min-width:0}
          .dshWorkKnowledgeRow:hover,.dshWorkKnowledgeRow[data-selected=true]{background:var(--dsw-alias-interactive-bg-hover)}
          .dshWorkKnowledgeRow input{appearance:none;flex:none;width:16px;height:16px;margin:0;border:1px solid var(--dsw-alias-border-l2);border-radius:4px;background:transparent;cursor:pointer}
          .dshWorkKnowledgeRow input:checked{background:var(--dsw-alias-state-business-primary);border-color:var(--dsw-alias-state-business-primary);background-image:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 16'%3E%3Cpath d='m3 8 3 3 7-7' fill='none' stroke='white' stroke-width='2'/%3E%3C/svg%3E")}
          .dshWorkKnowledgeRow input:disabled{opacity:.4;cursor:default}
          .dshWorkKnowledgeIcon{box-sizing:border-box;display:grid;place-items:center;flex:none;width:32px;height:36px;border:1px solid var(--dsw-alias-border-l2);border-radius:8px;color:var(--dsw-alias-label-secondary)}
          .dshWorkResourceName{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--dsw-alias-label-primary)}
          .dshWorkKnowledgeModified{flex:none;font-size:12px;color:var(--dsw-alias-label-tertiary)}
          .dshWorkKnowledgeFooter{display:flex;align-items:center;gap:12px;flex:none;padding:16px}
          .dshWorkSelectionCount{margin-right:auto;color:var(--dsw-alias-label-tertiary)}
          .dshWorkKnowledgeFooter button{height:32px;padding:0 16px;border-radius:6px;font:inherit;white-space:nowrap}
          .dshWorkKnowledgeCancel{background:var(--dsw-alias-interactive-bg-hover);border-color:var(--dsw-alias-border-l2);color:var(--dsw-alias-label-primary)}
          .dshWorkKnowledgeConfirm{background:var(--dsw-alias-state-business-primary);color:var(--dsw-alias-label-primary-foreground);border:1px solid var(--dsw-alias-state-business-primary)}
          .dshWorkKnowledgeConfirm:hover:not(:disabled){background:color-mix(in srgb,var(--dsw-alias-state-business-primary) 88%,var(--dsw-alias-label-primary))}
          .dshWorkKnowledgeConfirm:disabled{opacity:.5}
          .dshWorkResourceError{padding:8px 12px;color:var(--dsw-alias-state-error-primary);font-size:12px}
          @media(max-width:1023px){.dshWorkKnowledgeDialog{width:min(400px,100%)}}
          @media(max-width:575px){.dshWorkKnowledgeModified{max-width:80px}.dshWorkKnowledgeFooter{flex-wrap:wrap}.dshWorkSelectionCount{flex:1 0 100%}}
        `
        document.head.appendChild(style)
        return () => style.remove()
      })
    }

    const DELIVERABLE_NS = 'desktop-work-deliverable-save'
    const DELIVERABLE_COPY = {
      zh: {
        action: '保存到知识空间', title: '保存到知识空间', subtitle: '把本次 Work 任务中已交付的文件保存到企业知识空间。',
        files: '待保存文件', filesCount: '{count} 个文件', checking: '正在检查保存能力…', preparing: '正在准备保存提案…',
        toolPreparing: '正在准备保存提案…', toolReady: '保存提案已生成，请在确认弹窗中完成保存。', toolFailed: '无法准备保存提案。', invalidResult: '保存提案数据不完整，请重新发起。',
        selectSpace: '目标知识空间', selectSpacePlaceholder: '请选择知识空间', searchPlaceholder: '搜索知识空间', search: '搜索', clearSearch: '清除搜索',
        loadingSpaces: '正在加载可写知识空间…', noSpaces: '没有可用的可写知识空间。', spacesFailed: '知识空间加载失败。', retrySpaces: '重试加载',
        rootNote: '文件将保存到所选空间的根目录。', renameNote: '遇到同名文件时会自动添加序号，不覆盖已有文件。',
        orphanNote: '注册失败时，服务端可能保留临时上传文件。', hintMissing: '没有找到名称匹配的知识空间，请手动选择。',
        hintAmbiguous: '有多个知识空间名称匹配，请手动选择。', spaceUnavailable: '目标知识空间已不可用，请重新选择。',
        confirm: '确认保存', cancel: '取消', close: '关闭', retry: '重试', restart: '重新发起保存', cancelSave: '取消保存',
        pending: '等待保存', uploading: '正在上传', registering: '正在注册', saved: '已保存', pendingApproval: '待审批',
        failed: '保存失败', cancelled: '已取消', saving: '正在保存…', savedCount: '已保存 {count} 个文件',
        parsePending: '待解析', parsing: '解析中', parsed: '解析完成', parseUnknown: '解析状态未知',
        presentUnavailable: '当前 Work 会话没有提供交付物工具，无法保存文件。',
        surfaceUnavailable: '请在此 Work 会话中打开保存入口后再试。',
        accountUnavailable: '请先连接企业账号，再保存到知识空间。',
        noFiles: '没有可保存的已交付文件。', spaceRequired: '请选择目标知识空间。',
        stale: '此确认卡已被新的保存提案替换，请使用最新确认卡。', expired: '此保存提案已过期，请重新发起。',
        changed: '文件在确认后发生变化，请重新发起保存。', busy: '此 Work 任务已有保存操作，请等待完成。',
        duplicateName: '同名文件过多，请重命名后再保存。',
        contentExists: '该文件内容已存在于知识空间，无需重复上传。',
        leaseLost: 'Work 会话保存许可已失效，请重新打开后重试。',
        resultIncomplete: '保存结果提前结束；未返回结果的文件不会显示为成功。',
        dismissed: '已取消保存。', spaceLimit: '空间列表达到上限，请搜索缩小范围。'
      },
      en: {
        action: 'Save to knowledge space', title: 'Save to knowledge space', subtitle: 'Save files delivered in this Work task to an enterprise knowledge space.',
        files: 'Files to save', filesCount: '{count} files', checking: 'Checking save availability…', preparing: 'Preparing save proposal…',
        toolPreparing: 'Preparing save proposal…', toolReady: 'The save proposal is ready. Finish saving in the confirmation dialog.', toolFailed: 'The save proposal could not be prepared.', invalidResult: 'The save proposal is incomplete. Start again.',
        selectSpace: 'Target knowledge space', selectSpacePlaceholder: 'Choose a knowledge space', searchPlaceholder: 'Search knowledge spaces', search: 'Search', clearSearch: 'Clear search',
        loadingSpaces: 'Loading writable knowledge spaces…', noSpaces: 'No writable knowledge spaces are available.', spacesFailed: 'Knowledge spaces could not be loaded.', retrySpaces: 'Retry',
        rootNote: 'Files are saved to the root of the selected space.', renameNote: 'Same-name files get a numeric suffix; existing files are not overwritten.',
        orphanNote: 'If registration fails, the service may keep temporary uploaded files.', hintMissing: 'No knowledge space matches that name. Choose one manually.',
        hintAmbiguous: 'More than one knowledge space matches that name. Choose one manually.', spaceUnavailable: 'The target knowledge space is no longer available. Choose another.',
        confirm: 'Save', cancel: 'Cancel', close: 'Close', retry: 'Retry', restart: 'Start a new save', cancelSave: 'Cancel save',
        pending: 'Waiting', uploading: 'Uploading', registering: 'Registering', saved: 'Saved', pendingApproval: 'Pending approval',
        failed: 'Save failed', cancelled: 'Cancelled', saving: 'Saving…', savedCount: '{count} files saved',
        parsePending: 'Pending parsing', parsing: 'Parsing', parsed: 'Parsed', parseUnknown: 'Parse status unknown',
        presentUnavailable: 'This Work task does not provide deliverable tools, so files cannot be saved.',
        surfaceUnavailable: 'Open this save action from its Work task and try again.',
        accountUnavailable: 'Connect your enterprise account before saving to a knowledge space.',
        noFiles: 'There are no delivered files to save.', spaceRequired: 'Choose a target knowledge space.',
        stale: 'A newer save proposal replaced this card. Use the newest confirmation card.', expired: 'This save proposal expired. Start again.',
        changed: 'A file changed after confirmation. Start the save again.', busy: 'Another save is running in this Work task. Wait for it to finish.',
        duplicateName: 'Too many files share this name. Rename the file and save again.',
        contentExists: 'This file already exists in the knowledge space.',
        leaseLost: 'The Work save permission expired. Reopen the task and try again.',
        resultIncomplete: 'The save result ended early; files without a result are not shown as saved.',
        dismissed: 'Save cancelled.', spaceLimit: 'The space list reached its limit. Search to narrow it down.'
      }
    }

    function workDeliverableErrorCopy(code, fallback, t) {
      switch (code) {
        case 'SURFACE_REQUIRED':
        case 'SURFACE_EXPIRED': return t('surfaceUnavailable')
        case 'ACCOUNT_CHANGED': return t('accountUnavailable')
        case 'PRESENT_UNAVAILABLE': return t('presentUnavailable')
        case 'PROPOSAL_EXPIRED': return t('expired')
        case 'PROPOSAL_REPLACED':
        case 'PROPOSAL_NOT_FOUND': return t('stale')
        case 'FILE_CHANGED': return t('changed')
        case 'SPACE_NOT_FOUND':
        case 'SPACE_NOT_WRITABLE': return t('spaceUnavailable')
        case 'BUSY': return t('busy')
        case 'DUPLICATE_NAME': return t('duplicateName')
        case 'CONTENT_EXISTS': return t('contentExists')
        case 'CANCELLED': return t('cancelled')
        default: return fallback
      }
    }

    function workDeliverableFailure(code, message) {
      return Object.assign(new Error(message), { code })
    }

    function selectWorkDeliverableSurfaceSession({ navigation, sessionList, liveFor } = {}) {
      if (navigation?.mode !== 'work') return undefined
      if (navigation.workspacePath !== '/chat') return undefined
      if (navigation.nativeWork !== true) return undefined
      if (navigation.panelOpen !== false) return undefined
      if (navigation.workspaceNative === true) return undefined
      if (navigation.remotePageId) return undefined
      if (navigation.hostedApp) return undefined
      if (!navigation.connected) return undefined
      const rows = Object.values(sessionList?.byId ?? {})
      const mainViewSessions = rows.filter(row => (row?.retainedBy?.mainView ?? 0) > 0)
      if (mainViewSessions.length !== 1) return undefined
      const current = mainViewSessions[0]
      if (typeof current?.id !== 'string' || !current.id) return undefined
      const live = liveFor?.(current.id)
      if (!live) return undefined
      if (live.id !== undefined && live.id !== current.id) return undefined
      const header = live.header ?? current.header
      if ((header?.delegationDepth ?? 0) !== 0) return undefined
      return current.id
    }

    function createWorkDeliverableSurface(navigation, sessions) {
      const hasWindow = typeof window !== 'undefined'
      const hasDocument = typeof document !== 'undefined'
      const canListenWindow = hasWindow && typeof window.addEventListener === 'function'
      const canListenDocument = hasDocument && typeof document.addEventListener === 'function'
      const bridge = hasWindow ? window.dshWorkDeliverableSurface : undefined
      const idle = { phase: 'idle', sessionId: undefined, token: undefined, leaseId: undefined, expiresAt: undefined, error: undefined }
      let value = idle
      const listeners = new Set()
      let generation = 0
      let retryTimer
      let renewTimer
      let disposed = false
      const publish = patch => {
        value = { ...value, ...patch }
        for (const listener of listeners) listener()
      }
      const eligibleSession = () => {
        if (typeof navigation?.snapshot !== 'function') return undefined
        const sessionList = sessions?.list?.getSnapshot?.()
        if (!sessionList) return undefined
        return selectWorkDeliverableSurfaceSession({
          navigation: navigation.snapshot(),
          sessionList,
          liveFor: id => sessions?.binding?.(id)?.session?.getSnapshot?.()
        })
      }
      const detach = token => {
        if (!token || !bridge?.detach) return
        void bridge.detach(token).catch(() => undefined)
      }
      const clearTimers = () => {
        clearTimeout(retryTimer)
        clearTimeout(renewTimer)
        retryTimer = undefined
        renewTimer = undefined
      }
      const scheduleRenew = () => {
        clearTimeout(renewTimer)
        renewTimer = setTimeout(() => { void renew() }, 10 * 60 * 1000)
      }
      const renew = async () => {
        clearTimeout(renewTimer)
        if (disposed || value.phase !== 'active' || !value.token) return
        const request = generation
        try {
          const lease = await bridge.renew(value.token, value.sessionId)
          if (request !== generation) return
          publish({ token: lease.token, leaseId: lease.leaseId, expiresAt: lease.expiresAt, error: undefined })
          scheduleRenew()
        } catch {
          if (request !== generation) return
          const old = value.token
          const id = value.sessionId
          publish({ phase: 'idle', sessionId: id, token: undefined, leaseId: undefined, expiresAt: undefined })
          detach(old)
          void reconcile()
        }
      }
      const reconcile = async () => {
        if (disposed) return
        if (!bridge?.attach) {
          publish({ phase: 'unavailable', token: undefined, leaseId: undefined, expiresAt: undefined, error: undefined })
          return
        }
        const id = eligibleSession()
        if (!id) {
          const old = value.token
          generation += 1
          clearTimers()
          if (old) detach(old)
          publish({ ...idle })
          return
        }
        if (value.sessionId === id && (value.phase === 'active' || value.phase === 'attaching')) return
        const request = ++generation
        const old = value.token
        clearTimers()
        if (old) detach(old)
        publish({ phase: 'attaching', sessionId: id, token: undefined, leaseId: undefined, expiresAt: undefined, error: undefined })
        try {
          const lease = await bridge.attach(id)
          if (request !== generation || eligibleSession() !== id) {
            detach(lease.token)
            return
          }
          publish({ phase: 'active', sessionId: id, token: lease.token, leaseId: lease.leaseId, expiresAt: lease.expiresAt, error: undefined })
          scheduleRenew()
        } catch (error) {
          if (request !== generation) return
          publish({ phase: 'error', sessionId: id, token: undefined, leaseId: undefined, expiresAt: undefined, error: error?.message })
          clearTimeout(retryTimer)
          retryTimer = setTimeout(() => { void reconcile() }, 30_000)
        }
      }
      const onFocus = () => {
        if (!hasDocument) return
        if (document.visibilityState === 'hidden') return
        if (value.phase === 'active') void renew()
        else void reconcile()
      }
      const unsubscribeNavigation = typeof navigation?.subscribe === 'function'
        ? navigation.subscribe(() => { void reconcile() })
        : () => undefined
      const unsubscribeSessions = typeof sessions?.list?.subscribe === 'function'
        ? sessions.list.subscribe(() => { void reconcile() })
        : () => undefined
      if (canListenWindow) window.addEventListener('focus', onFocus)
      if (canListenDocument) document.addEventListener('visibilitychange', onFocus)
      void reconcile()
      return {
        snapshot: () => value,
        subscribe: listener => { listeners.add(listener); return () => listeners.delete(listener) },
        tokenFor: sessionId => value.phase === 'active' && value.sessionId === sessionId ? value.token : undefined,
        refresh: () => reconcile(),
        dispose() {
          disposed = true
          generation += 1
          clearTimers()
          unsubscribeNavigation()
          unsubscribeSessions()
          if (canListenWindow) window.removeEventListener('focus', onFocus)
          if (canListenDocument) document.removeEventListener('visibilitychange', onFocus)
          const old = value.token
          value = idle
          detach(old)
          listeners.clear()
        }
      }
    }

    function createWorkDeliverableProposalRegistry() {
      const bySession = new Map()
      const listeners = new Set()
      const publish = () => { for (const listener of listeners) listener() }
      return {
        subscribe: listener => { listeners.add(listener); return () => listeners.delete(listener) },
        current: sessionId => bySession.get(sessionId),
        claim(sessionId, proposalId) { bySession.set(sessionId, proposalId); publish() },
        clear(sessionId, proposalId) {
          if (bySession.get(sessionId) !== proposalId) return
          bySession.delete(sessionId)
          publish()
        },
        dispose() { bySession.clear(); listeners.clear() }
      }
    }

    async function workDeliverableRequest(body, signal) {
      const response = await fetch('/api/enterprise.work-deliverables', {
        method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), signal
      })
      const data = await response.json().catch(() => ({}))
      if (!response.ok) {
        throw workDeliverableFailure(
          typeof data.errorCode === 'string' ? data.errorCode : 'INTERNAL_ERROR',
          typeof data.error === 'string' && data.error ? data.error : `Save request failed (${response.status}).`
        )
      }
      return data
    }

    function readWorkDeliverableToolMeta(meta) {
      if (!meta || typeof meta !== 'object' || Array.isArray(meta) || meta.kind !== 'work-deliverable-save') return undefined
      if (!Array.isArray(meta.files) || meta.files.length === 0 || meta.files.length > 8) return undefined
      const files = []
      for (const row of meta.files) {
        if (!row || typeof row !== 'object' || Array.isArray(row)) return undefined
        if (!Number.isSafeInteger(row.seq) || row.seq < 0 || !Number.isSafeInteger(row.index) || row.index < 0 ||
            typeof row.name !== 'string' || row.name.length === 0 ||
            /[\u0000-\u001f\u007f/\\]/u.test(row.name) ||
            !Number.isSafeInteger(row.turn) || row.turn < 0) return undefined
        files.push({
          seq: row.seq, index: row.index, name: row.name, turn: row.turn,
          ...(typeof row.description === 'string' ? { description: row.description } : {}),
          ...(Number.isSafeInteger(row.sizeBytes) ? { sizeBytes: row.sizeBytes } : {})
        })
      }
      return {
        files,
        ...(typeof meta.spaceHint === 'string' && meta.spaceHint.length > 0 ? { spaceHint: meta.spaceHint } : {})
      }
    }

    function workDeliverablePhaseLabel(phase, t) {
      return phase === 'registering' ? t('registering') : phase === 'uploading' ? t('uploading') : t('pending')
    }

    function workDeliverableParseLabel(status, t) {
      if (status === 'pending') return t('parsePending')
      if (status === 'parsing') return t('parsing')
      if (status === 'parsed') return t('parsed')
      if (status === 'unknown') return t('parseUnknown')
      return ''
    }

    function reduceWorkDeliverableSaveEvent(results, event, fileCount) {
      if (!event || typeof event !== 'object' || Array.isArray(event)) return results
      if (!Number.isSafeInteger(event.index) || event.index < 0 || event.index >= fileCount) return results
      const previous = results[event.index] ?? {}
      if (event.type === 'file-start') {
        return {
          ...results,
          [event.index]: { ...previous, name: event.name, savedName: undefined, status: 'pending', phase: undefined, message: undefined }
        }
      }
      if (event.type === 'file-phase') {
        return {
          ...results,
          [event.index]: { ...previous, name: event.name, phase: event.phase === 'registering' ? 'registering' : 'uploading' }
        }
      }
      if (event.type === 'file-result') {
        const status = ['saved', 'pending_approval', 'failed', 'cancelled'].includes(event.status) ? event.status : 'failed'
        return {
          ...results,
          [event.index]: {
            name: event.name, status, phase: undefined,
            ...(typeof event.fileName === 'string' && event.fileName ? { savedName: event.fileName } : {}),
            ...(typeof event.parseStatus === 'string' ? { parseStatus: event.parseStatus } : {}),
            ...(typeof event.message === 'string' && event.message ? { message: event.message } : {}),
            ...(typeof event.errorCode === 'string' && event.errorCode ? { errorCode: event.errorCode } : {})
          }
        }
      }
      return results
    }

    function workDeliverableFileLabel(row, stage, t) {
      if (!row) return stage === 'ready' ? t('pending') : ''
      if (row.phase) return workDeliverablePhaseLabel(row.phase, t)
      if (row.status === 'saved') return [t('saved'), workDeliverableParseLabel(row.parseStatus, t)].filter(Boolean).join(' · ')
      if (row.status === 'pending_approval') return t('pendingApproval')
      if (row.status === 'failed') return t('failed')
      if (row.status === 'cancelled') return t('cancelled')
      return stage === 'ready' ? t('pending') : ''
    }

    function workDeliverableSpaceOptions(spaces, suggested, selectedId, known) {
      const rows = Array.isArray(spaces) ? [...spaces] : []
      const selected = Number.isSafeInteger(selectedId)
        ? known?.get?.(selectedId) ?? (suggested?.id === selectedId ? suggested : undefined)
        : undefined
      for (const space of [suggested, selected]) {
        if (!space || !Number.isSafeInteger(space.id) || rows.some(row => row.id === space.id)) continue
        const candidate = known?.get?.(space.id) ?? space
        if (candidate && Number.isSafeInteger(candidate.id) && typeof candidate.name === 'string') rows.push(candidate)
      }
      return rows
    }

    function canConfirmWorkDeliverableSave({ proposal, spaceId, saving, stale, stage }) {
      return Boolean(proposal && Number.isSafeInteger(spaceId) && spaceId > 0 && !saving && !stale && stage === 'ready')
    }

    function WorkDeliverableIcon({ kind = 'save' }) {
      const path = kind === 'book'
        ? React.createElement('path', { d: 'M4 5.5A2.5 2.5 0 0 1 6.5 3H20v16.5H6.5A2.5 2.5 0 0 0 4 22V5.5Zm0 0A2.5 2.5 0 0 0 6.5 8H20M8 12h8M8 16h5' })
        : React.createElement(React.Fragment, null,
          React.createElement('path', { d: 'M4 5.5A2.5 2.5 0 0 1 6.5 3H20v18H6.5A2.5 2.5 0 0 0 4 23.5V5.5Z' }),
          React.createElement('path', { d: 'M11 9h6M14 6v6M11 17h6' }))
      return React.createElement('svg', {
        width: 16, height: 16, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor',
        strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true
      }, path)
    }

    function WorkDeliverableSavePanel(props) {
      const { surface, proposals, sessionId, initialFiles, variant, onClose, t } = props
      const sourceRef = React.useRef(props.source)
      sourceRef.current = props.source
      const spaceHint = props.spaceHint
      const sourceKey = props.source.actionUrl ?? (props.source.files ?? []).map(file => `${file.seq}:${file.index}`).join(',')
      const surfaceState = React.useSyncExternalStore(surface.subscribe, surface.snapshot)
      const token = surfaceState.phase === 'active' && surfaceState.sessionId === sessionId ? surfaceState.token : undefined
      const currentProposal = React.useSyncExternalStore(proposals.subscribe, () => proposals.current(sessionId))
      const [stage, setStage] = React.useState('idle')
      const [proposal, setProposal] = React.useState(null)
      const [spaces, setSpaces] = React.useState([])
      const [spacesPhase, setSpacesPhase] = React.useState('idle')
      const [spacesError, setSpacesError] = React.useState('')
      const [spacesAttempt, retrySpaces] = React.useReducer(count => count + 1, 0)
      const [keyword, setKeyword] = React.useState('')
      const [query, setQuery] = React.useState('')
      const [spaceId, setSpaceId] = React.useState(undefined)
      const [results, setResults] = React.useState({})
      const [error, setError] = React.useState('')
      const [errorCode, setErrorCode] = React.useState('')
      const [notice, setNotice] = React.useState('')
      const [attempt, setAttempt] = React.useState(0)
      const [dismissed, setDismissed] = React.useState(false)
      const [saving, setSaving] = React.useState(false)
      const [complete, setComplete] = React.useState(false)
      const saveAbort = React.useRef()
      const savingRef = React.useRef(false)
      const knownSpaces = React.useRef(new Map())
      const onCloseRef = React.useRef(onClose)
      onCloseRef.current = onClose
      const stale = Boolean(proposal && currentProposal && currentProposal !== proposal.proposalId)

      React.useEffect(() => {
        if (dismissed) return undefined
        if (savingRef.current) return undefined
        if (!token) {
          setStage(surfaceState.phase === 'error' ? 'error' : 'unavailable')
          setError(surfaceState.phase === 'error' && surfaceState.error ? surfaceState.error : '')
          setErrorCode('')
          return undefined
        }
        const abort = new AbortController()
        let active = true
        setStage('checking'); setError(''); setErrorCode(''); setNotice(''); setProposal(null)
        setResults({}); setComplete(false); setSpaceId(undefined); setSpaces([]); setSpacesPhase('idle'); setSpacesError('')
        setKeyword(''); setQuery(''); knownSpaces.current = new Map()
        workDeliverableRequest({ operation: 'availability', token, sessionId }, abort.signal)
          .then(result => {
            if (!active) return undefined
            if (!result?.connectionReady) throw workDeliverableFailure('ACCOUNT_CHANGED', t('accountUnavailable'))
            if (!result.presentAvailable) throw workDeliverableFailure('PRESENT_UNAVAILABLE', t('presentUnavailable'))
            if (!result.surfaceActive) throw workDeliverableFailure('SURFACE_REQUIRED', t('surfaceUnavailable'))
            setStage('preparing')
            const source = sourceRef.current
            return workDeliverableRequest({
              operation: 'prepare', token, sessionId,
              ...(source.actionUrl ? { actionUrl: source.actionUrl } : { files: source.files }),
              ...(spaceHint ? { spaceHint } : {})
            }, abort.signal)
          })
          .then(result => {
            if (!active || !result) return
            if (typeof result.proposalId !== 'string' || !Array.isArray(result.files) || result.files.length === 0) {
              throw workDeliverableFailure('INVALID_RESPONSE', t('invalidResult'))
            }
            proposals.claim(sessionId, result.proposalId)
            knownSpaces.current = new Map()
            if (result.suggestedSpace) knownSpaces.current.set(result.suggestedSpace.id, result.suggestedSpace)
            setProposal(result)
            setSpaceId(result.suggestedSpace?.id)
            if (result.spaceHintStatus === 'missing') setNotice(t('hintMissing'))
            else if (result.spaceHintStatus === 'ambiguous') setNotice(t('hintAmbiguous'))
            setStage('ready')
          })
          .catch(reason => {
            if (!active || abort.signal.aborted) return
            setStage('error')
            setError(reason?.message || t('toolFailed'))
            setErrorCode(typeof reason?.code === 'string' ? reason.code : '')
          })
        return () => { active = false; abort.abort() }
      }, [token, sessionId, attempt, dismissed, sourceKey, spaceHint, surfaceState.phase, surfaceState.error])

      React.useEffect(() => {
        if (!token || !proposal || stage !== 'ready') return undefined
        const abort = new AbortController()
        setSpacesPhase('loading'); setSpacesError('')
        workDeliverableRequest({
          operation: 'spaces', token, sessionId,
          ...(query ? { keyword: query } : {})
        }, abort.signal)
          .then(result => {
            if (abort.signal.aborted) return
            const rows = Array.isArray(result?.spaces) ? result.spaces : []
            for (const row of rows) {
              if (row && Number.isSafeInteger(row.id)) knownSpaces.current.set(row.id, row)
            }
            setSpaces(rows)
            setSpacesPhase('ready')
          })
          .catch(reason => {
            if (!abort.signal.aborted) {
              setSpacesPhase('error')
              setSpacesError(reason?.message || t('spacesFailed'))
            }
          })
        return () => abort.abort()
      }, [token, sessionId, proposal, stage, query, spacesAttempt])

      React.useEffect(() => {
        if (!proposal || spacesPhase !== 'ready' || spaceId === undefined || query) return
        if (spaces.some(space => space.id === spaceId) || proposal.suggestedSpace?.id === spaceId) return
        setSpaceId(undefined)
        setNotice(t('spaceUnavailable'))
      }, [spaces, spacesPhase, spaceId, proposal, query])

      React.useEffect(() => () => { saveAbort.current?.abort() }, [])

      const options = React.useMemo(() => {
        return workDeliverableSpaceOptions(
          spaces,
          proposal?.suggestedSpace,
          spaceId,
          knownSpaces.current
        )
      }, [spaces, proposal, spaceId])

      const submitSearch = event => {
        event?.preventDefault?.()
        event?.stopPropagation?.()
        setQuery(keyword.trim())
      }
      const clearSearch = () => { setKeyword(''); setQuery('') }

      const markPending = (status, message) => {
        setResults(previous => {
          const next = { ...previous }
          for (const [index, row] of Object.entries(next)) {
            if (row.status !== 'pending' && row.status !== 'saved' && row.status !== 'pending_approval') continue
            if (row.status === 'saved' || row.status === 'pending_approval') continue
            next[index] = { ...row, status, phase: undefined, ...(message ? { message } : {}) }
          }
          return next
        })
      }

      const startSave = async () => {
        if (!token || !proposal || spaceId === undefined || savingRef.current) return
        if (stale) { setError(t('stale')); setErrorCode('PROPOSAL_REPLACED'); return }
        savingRef.current = true
        setSaving(true); setComplete(false); setError(''); setErrorCode(''); setNotice('')
        const initial = {}
        for (let index = 0; index < proposal.files.length; index += 1) {
          initial[index] = { name: proposal.files[index].name, status: 'pending' }
        }
        setResults(initial)
        const abort = new AbortController()
        saveAbort.current = abort
        let sawDone = false
        const applyEvent = event => {
          if (!event || typeof event !== 'object') return
          if (event.type === 'done') { sawDone = true; setComplete(true); return }
          setResults(previous => reduceWorkDeliverableSaveEvent(previous, event, proposal.files.length))
        }
        try {
          const response = await fetch('/api/enterprise.work-deliverables', {
            method: 'POST', headers: { 'content-type': 'application/json' }, signal: abort.signal,
            body: JSON.stringify({ operation: 'save', token, sessionId, proposalId: proposal.proposalId, spaceId })
          })
          if (!response.ok) {
            const data = await response.json().catch(() => ({}))
            throw workDeliverableFailure(
              typeof data.errorCode === 'string' ? data.errorCode : 'INTERNAL_ERROR',
              typeof data.error === 'string' && data.error ? data.error : t('failed')
            )
          }
          if (!response.body) throw workDeliverableFailure('INVALID_RESPONSE', t('failed'))
          const reader = response.body.getReader()
          const decoder = new TextDecoder()
          let buffer = ''
          const consume = line => {
            if (!line.trim()) return
            try { applyEvent(JSON.parse(line)) } catch { /* One malformed result line must not hide completed files. */ }
          }
          while (true) {
            const { value, done } = await reader.read()
            if (done) break
            buffer += decoder.decode(value, { stream: true })
            let newline
            while ((newline = buffer.indexOf('\n')) >= 0) {
              consume(buffer.slice(0, newline))
              buffer = buffer.slice(newline + 1)
            }
          }
          buffer += decoder.decode()
          consume(buffer)
          if (!sawDone) {
            setError(t('resultIncomplete'))
            markPending('failed', t('resultIncomplete'))
          }
        } catch (reason) {
          if (abort.signal.aborted) {
            setResults(previous => {
              const next = { ...previous }
              for (const [index, row] of Object.entries(next)) {
                if (row.status === 'pending' || row.status === 'uploading' || row.status === 'registering') {
                  next[index] = { ...row, status: 'cancelled', phase: undefined }
                }
              }
              return next
            })
          } else {
            const code = typeof reason?.code === 'string' ? reason.code : 'INTERNAL_ERROR'
            setError(reason?.message || t('failed'))
            setErrorCode(code)
            markPending('failed', reason?.message || t('failed'))
          }
        } finally {
          if (saveAbort.current === abort) saveAbort.current = undefined
          savingRef.current = false
          setSaving(false)
          setComplete(true)
          proposals.clear(sessionId, proposal.proposalId)
        }
      }

      const close = () => {
        saveAbort.current?.abort()
        onClose?.()
      }
      const restart = () => {
        saveAbort.current?.abort()
        setAttempt(count => count + 1)
      }
      const displayError = errorCode ? workDeliverableErrorCopy(errorCode, error, t) : error
      const files = proposal?.files ?? initialFiles ?? []
      const suggestionNotice = notice
      const canConfirm = canConfirmWorkDeliverableSave({ proposal, spaceId, saving, stale, stage })
      React.useEffect(() => {
        if (variant !== 'modal' || !complete || saving) return undefined
        const rows = Object.values(results)
        if (rows.length === 0) return undefined
        if (!rows.every(row => row.status === 'saved')) return undefined
        // Let the success state paint once, then close so the modal does not
        // block the Work task.
        const timer = setTimeout(() => { onCloseRef.current?.() }, 800)
        return () => clearTimeout(timer)
      }, [complete, saving, results, variant])
      const statusSummary = (() => {
        const rows = Object.values(results)
        const saved = rows.filter(row => row.status === 'saved').length
        const pendingApproval = rows.filter(row => row.status === 'pending_approval').length
        const failed = rows.filter(row => row.status === 'failed').length
        const cancelled = rows.filter(row => row.status === 'cancelled').length
        if (!rows.length) return ''
        if (saved || pendingApproval) {
          const parts = [t('savedCount', { count: saved })]
          if (pendingApproval) parts.push(`${t('pendingApproval')}: ${pendingApproval}`)
          if (failed) parts.push(`${t('failed')}: ${failed}`)
          if (cancelled) parts.push(`${t('cancelled')}: ${cancelled}`)
          return parts.join(' · ')
        }
        if (failed || cancelled) {
          return [failed ? `${t('failed')}: ${failed}` : '', cancelled ? `${t('cancelled')}: ${cancelled}` : ''].filter(Boolean).join(' · ')
        }
        return ''
      })()

      if (variant === 'inline' && dismissed) {
        return React.createElement('section', { className: 'dshWorkDeliverableCard dshWorkDeliverableCardDismissed' },
          React.createElement('div', { className: 'dshWorkDeliverableHeader' },
            React.createElement(WorkDeliverableIcon, { kind: 'save' }),
            React.createElement('span', null, t('dismissed')),
            React.createElement('button', { type: 'button', className: 'dshWorkDeliverableLink', onClick: () => { setDismissed(false); restart() } }, t('restart'))))
      }

      const heading = React.createElement('div', { className: 'dshWorkDeliverableHeading' },
        React.createElement('div', { className: 'dshWorkDeliverableTitle' },
          React.createElement(WorkDeliverableIcon, { kind: 'save' }),
          React.createElement('h2', null, t('title')),
          files.length > 0 && React.createElement('span', { className: 'dshWorkDeliverableBadge' }, t('filesCount', { count: files.length }))),
        React.createElement('p', { className: 'dshWorkDeliverableSubtitle' }, t('subtitle')))

      const body = React.createElement(React.Fragment, null,
        // The modal header owns the heading so the dialog has one title, not a
        // chrome title plus a duplicated in-body heading.
        variant !== 'modal' && heading,
        (stage === 'checking' || stage === 'preparing' || stage === 'unavailable') && React.createElement('div', { className: 'dshWorkDeliverableProgress', role: 'status' },
          stage === 'unavailable' ? t('surfaceUnavailable') : stage === 'checking' ? t('checking') : t('preparing')),
        stage === 'error' && React.createElement('div', { className: 'dshWorkDeliverableError', role: 'alert' },
          React.createElement('span', null, displayError || t('toolFailed')),
          React.createElement('button', { type: 'button', className: 'dshWorkDeliverableLink', onClick: () => setAttempt(count => count + 1) }, t('retry'))),
        suggestionNotice && React.createElement('div', { className: 'dshWorkDeliverableNotice', role: 'status' }, suggestionNotice),
        files.length > 0 && React.createElement('section', { className: 'dshWorkDeliverableFiles', 'aria-label': t('files') },
          React.createElement('h3', null, t('files')),
          React.createElement('ul', null, files.map((file, index) => {
            const row = results[index]
            const status = row?.status
            const label = workDeliverableFileLabel(row, stage, t)
            return React.createElement('li', {
              key: `${file.seq}:${file.index}:${index}`, className: 'dshWorkDeliverableFile',
              'data-status': status ?? undefined
            },
            React.createElement('span', { className: 'dshWorkDeliverableFileIcon' }, React.createElement(WorkDeliverableIcon, { kind: 'book' })),
            React.createElement('div', { className: 'dshWorkDeliverableFileBody' },
              React.createElement('span', {
                className: 'dshWorkDeliverableFileName',
                title: row?.savedName ? `${file.name} → ${row.savedName}` : file.name
              }, row?.savedName ?? file.name),
              row?.message && React.createElement('span', { className: 'dshWorkDeliverableFileMessage' },
                row.errorCode ? workDeliverableErrorCopy(row.errorCode, row.message, t) : row.message)),
            label && React.createElement('span', { className: 'dshWorkDeliverableFileStatus', 'aria-live': 'polite' }, label))
          }))),
        (stage === 'ready' || saving || complete) && React.createElement('section', { className: 'dshWorkDeliverableSpace' },
          React.createElement('label', { className: 'dshWorkDeliverableLabel', htmlFor: 'dsh-work-deliverable-space' }, t('selectSpace')),
          React.createElement('select', {
            id: 'dsh-work-deliverable-space', className: 'dshWorkDeliverableSelect', value: spaceId ?? '',
            disabled: saving || spacesPhase === 'loading' || stale,
            onChange: event => setSpaceId(event.target.value ? Number(event.target.value) : undefined)
          },
          React.createElement('option', { value: '' }, t('selectSpacePlaceholder')),
          options.map(space => React.createElement('option', { key: space.id, value: space.id }, space.name))),
          spacesPhase === 'loading' && React.createElement('p', { className: 'dshWorkDeliverableNote', role: 'status' }, t('loadingSpaces')),
          spacesPhase === 'error' && React.createElement('p', { className: 'dshWorkDeliverableNote dshWorkDeliverableNoteError', role: 'alert' },
            spacesError || t('spacesFailed'),
            React.createElement('button', { type: 'button', className: 'dshWorkDeliverableLink', onClick: retrySpaces }, t('retrySpaces'))),
          spacesPhase === 'ready' && spaces.length === 0 && !proposal?.suggestedSpace &&
            React.createElement('p', { className: 'dshWorkDeliverableNote' }, t('noSpaces')),
          spaces.length >= 200 && React.createElement('p', { className: 'dshWorkDeliverableNote' }, t('spaceLimit')),
          React.createElement('form', { className: 'dshWorkDeliverableSearch', onSubmit: submitSearch },
            React.createElement('input', {
              type: 'search', value: keyword, placeholder: t('searchPlaceholder'), 'aria-label': t('searchPlaceholder'),
              disabled: saving, onChange: event => setKeyword(event.target.value)
            }),
            React.createElement('button', { type: 'submit', disabled: saving }, t('search')),
            query && React.createElement('button', { type: 'button', disabled: saving, onClick: clearSearch }, t('clearSearch'))),
          React.createElement('p', { className: 'dshWorkDeliverableNote' }, t('rootNote')),
          React.createElement('p', { className: 'dshWorkDeliverableNote' }, t('renameNote')),
          React.createElement('p', { className: 'dshWorkDeliverableNote dshWorkDeliverableNoteMuted' }, t('orphanNote'))),
        (saving || complete) && statusSummary && React.createElement('p', { className: 'dshWorkDeliverableSummary', role: 'status' }, statusSummary),
        complete && displayError && React.createElement('div', { className: 'dshWorkDeliverableError', role: 'alert' }, displayError),
        React.createElement('footer', { className: 'dshWorkDeliverableFooter' },
          React.createElement('span', { className: 'dshWorkDeliverableFooterNote', role: 'status' },
            saving ? t('saving') : stale ? t('stale') : ''),
          React.createElement('div', { className: 'dshWorkDeliverableFooterActions' },
            saving
              ? React.createElement(Button, { variant: 'outline', onClick: () => saveAbort.current?.abort() }, t('cancelSave'))
              : React.createElement(Button, {
                variant: 'outline',
                onClick: () => { if (variant === 'modal') close(); else setDismissed(true) }
              }, variant === 'modal' && complete ? t('close') : t('cancel')),
            complete
              ? React.createElement(Button, { variant: 'primary', onClick: restart }, t('restart'))
              : React.createElement(Button, {
                variant: 'primary', disabled: !canConfirm,
                onClick: () => { void startSave() }
              }, saving ? t('saving') : stage === 'ready' ? t('confirm') : stage === 'error' ? t('retry') : t('preparing')))))

      if (variant === 'inline') {
        return React.createElement('section', { className: 'dshWorkDeliverableCard', 'aria-label': t('title') }, body)
      }
      return React.createElement(React.Fragment, null,
        React.createElement('header', { className: 'dshWorkDeliverableDialogHeader' },
          heading,
          React.createElement('button', { type: 'button', onClick: close, 'aria-label': t('close') }, '×')),
        React.createElement('div', { className: 'dshWorkDeliverableDialogBody' }, body))
    }

    const WORK_DELIVERABLE_PROMPT_WINDOW_MS = 2 * 60 * 1000
    function shouldPromptWorkDeliverable({ phase, meta, time, now = Date.now() }) {
      if (phase !== 'result' || !meta || typeof time !== 'number') return false
      const age = now - time
      return age >= -60 * 1000 && age <= WORK_DELIVERABLE_PROMPT_WINDOW_MS
    }

    function WorkDeliverableToolView(props) {
      const { block, phase, sessionId, prompt, t } = props
      const meta = phase === 'result' && !block?.isError ? readWorkDeliverableToolMeta(block?.meta) : undefined
      const callId = phase === 'result' && typeof block?.callId === 'string' ? block.callId : undefined
      const resultTime = phase === 'result' && typeof block?.time === 'number' ? block.time : undefined
      // Work collapses process tool rows to zero height, so the row itself
      // cannot carry the confirmation. Surface the proposal globally instead.
      React.useEffect(() => {
        if (!meta || !callId || !sessionId) return
        // Historical sessions restore their tool rows in bulk. Only a result
        // produced during the current visit should claim the confirmation card.
        if (!shouldPromptWorkDeliverable({ phase, meta, time: resultTime })) return
        prompt.open({ sessionId, callId, files: meta.files, spaceHint: meta.spaceHint })
      }, [meta, callId, sessionId, prompt, resultTime])
      if (phase === 'preparing' || phase === 'start') {
        return React.createElement('div', { className: 'dshWorkDeliverableToolStatus', role: 'status' },
          React.createElement(WorkDeliverableIcon, { kind: 'save' }), t('toolPreparing'))
      }
      if (phase !== 'result') return null
      if (block?.isError) {
        const code = typeof block.error?.code === 'string' ? block.error.code : ''
        const text = Array.isArray(block.content)
          ? block.content.filter(item => item?.type === 'text' && typeof item.text === 'string').map(item => item.text).join(' ')
          : ''
        return React.createElement('div', { className: 'dshWorkDeliverableToolStatus', role: 'alert' },
          React.createElement(WorkDeliverableIcon, { kind: 'save' }), workDeliverableErrorCopy(code, text || t('toolFailed'), t))
      }
      if (!meta) {
        return React.createElement('div', { className: 'dshWorkDeliverableToolStatus', role: 'status' },
          React.createElement(WorkDeliverableIcon, { kind: 'save' }), t('invalidResult'))
      }
      return React.createElement('div', { className: 'dshWorkDeliverableToolStatus', role: 'status' },
        React.createElement(WorkDeliverableIcon, { kind: 'save' }), t('toolReady'))
    }

    function createWorkDeliverableProposalPrompt() {
      let current
      const seen = new Set()
      const listeners = new Set()
      const publish = () => { for (const listener of listeners) listener() }
      return {
        subscribe: listener => { listeners.add(listener); return () => listeners.delete(listener) },
        snapshot: () => current,
        open(entry) {
          if (!entry?.callId || seen.has(entry.callId)) return
          seen.add(entry.callId)
          current = entry
          publish()
        },
        close(callId) {
          if (current?.callId !== callId) return
          current = undefined
          publish()
        },
        dispose() {
          current = undefined
          seen.clear()
          listeners.clear()
        }
      }
    }

    function WorkDeliverableProposalModal(props) {
      const { surface, proposals, prompt, t } = props
      const state = React.useSyncExternalStore(surface.subscribe, surface.snapshot)
      const entry = React.useSyncExternalStore(prompt.subscribe, prompt.snapshot)
      if (!entry) return null
      if (state.sessionId && state.sessionId !== entry.sessionId) return null
      const close = () => prompt.close(entry.callId)
      return React.createElement(Modal, {
        open: true, onClose: close, title: t('title'), headless: true, backdropBlur: false,
        className: 'dshWorkDeliverableDialog'
      }, React.createElement(WorkDeliverableSavePanel, {
        surface, proposals, sessionId: entry.sessionId, t, variant: 'modal',
        source: { files: entry.files.map(file => ({ seq: file.seq, index: file.index })) },
        initialFiles: entry.files, spaceHint: entry.spaceHint, onClose: close
      }))
    }

    function WorkDeliverableFileAction(props) {
      const { sessionId, actionUrl, surface, proposals, t } = props
      const state = React.useSyncExternalStore(surface.subscribe, surface.snapshot)
      const [open, setOpen] = React.useState(false)
      if (state.phase !== 'active' || state.sessionId !== sessionId) return null
      return React.createElement(React.Fragment, null,
        React.createElement('button', {
          type: 'button', className: 'dshWorkDeliverableFileAction', title: t('action'), 'aria-label': t('action'),
          onClick: () => setOpen(true)
        }, React.createElement(WorkDeliverableIcon, { kind: 'save' })),
        React.createElement(Modal, {
          open, onClose: () => setOpen(false), title: t('title'), headless: true, backdropBlur: false,
          className: 'dshWorkDeliverableDialog'
        }, open && React.createElement(WorkDeliverableSavePanel, {
          surface, proposals, sessionId, t, variant: 'modal',
          source: { actionUrl }, onClose: () => setOpen(false)
        })))
    }

    function installWorkDeliverableUI(ctx, surface) {
      const proposals = createWorkDeliverableProposalRegistry()
      const prompt = createWorkDeliverableProposalPrompt()
      ctx.effect(() => () => proposals.dispose(), 'desktop work deliverable proposals')
      ctx.effect(() => () => prompt.dispose(), 'desktop work deliverable prompt')
      ctx.effect(() => ctx.locale.register(DELIVERABLE_NS, DELIVERABLE_COPY), 'desktop work deliverable locale')
      const t = ctx.locale.bind(DELIVERABLE_NS)
      ctx.slots.inject('tool.call.toolview', () => ctx.slots.register({
        name: 'tool.call.toolview', id: 'desktop-work-deliverable-save', key: 'bisheng_knowledge_save', locale: DELIVERABLE_NS,
        inject: () => ({ surface, proposals, prompt, t })
      }, WorkDeliverableToolView))
      ctx.slots.inject('shell.overlay', () => ctx.slots.register({
        name: 'shell.overlay', id: 'desktop-work-deliverable-confirm', locale: DELIVERABLE_NS,
        inject: () => ({ surface, proposals, prompt, t })
      }, WorkDeliverableProposalModal))
      ctx.slots.inject('deliverables.file.actions', () => ctx.slots.register({
        name: 'deliverables.file.actions', id: 'desktop-work-deliverable-save', order: 10, locale: DELIVERABLE_NS,
        inject: () => ({ surface, proposals, t })
      }, WorkDeliverableFileAction))
      ctx.effect(() => {
        if (document.getElementById('desktop-work-deliverable-save-style')) return
        const style = document.createElement('style')
        style.dataset.plugin = 'dsh-desktop-client-ui'
        style.id = 'desktop-work-deliverable-save-style'
        style.textContent = `
          .dshWorkDeliverableCard{box-sizing:border-box;width:100%;max-width:720px;border:1px solid var(--dsw-alias-border-l2);border-radius:14px;background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary);font-size:14px;line-height:20px;overflow:hidden}
          .dshWorkDeliverableCardDismissed .dshWorkDeliverableHeader{display:flex;align-items:center;gap:8px;padding:12px 14px}
          .dshWorkDeliverableHeader{display:flex;align-items:center;gap:8px}
          .dshWorkDeliverableHeading{padding:16px 16px 0}
          .dshWorkDeliverableTitle{display:flex;align-items:center;gap:8px}
          .dshWorkDeliverableTitle h2{margin:0;font-size:15px;line-height:22px;font-weight:600}
          .dshWorkDeliverableBadge{padding:1px 8px;border-radius:999px;background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-secondary);font-size:12px;line-height:18px;white-space:nowrap}
          .dshWorkDeliverableSubtitle{margin:6px 0 0;color:var(--dsw-alias-label-secondary);font-size:13px;line-height:19px}
          .dshWorkDeliverableProgress{padding:12px 16px;color:var(--dsw-alias-label-secondary);font-size:13px}
          .dshWorkDeliverableError{display:flex;align-items:flex-start;gap:8px;margin:12px 16px 0;padding:10px 12px;border:1px solid color-mix(in srgb,var(--dsw-alias-state-error-primary) 35%,transparent);border-radius:8px;color:var(--dsw-alias-state-error-primary);background:color-mix(in srgb,var(--dsw-alias-state-error-primary) 8%,transparent);font-size:13px;line-height:19px}
          .dshWorkDeliverableError span{flex:1;min-width:0;overflow-wrap:anywhere}
          .dshWorkDeliverableNotice{margin:12px 16px 0;padding:8px 12px;border-radius:8px;background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-secondary);font-size:12px;line-height:18px}
          .dshWorkDeliverableFiles{padding:16px 16px 0}
          .dshWorkDeliverableFiles h3{margin:0 0 8px;font-size:12px;line-height:18px;font-weight:500;color:var(--dsw-alias-label-tertiary)}
          .dshWorkDeliverableFiles ul{list-style:none;margin:0;padding:0;border:1px solid var(--dsw-alias-border-l2);border-radius:10px;overflow:hidden}
          .dshWorkDeliverableFile{display:flex;align-items:flex-start;gap:10px;padding:10px 12px;min-width:0}
          .dshWorkDeliverableFile+.dshWorkDeliverableFile{border-top:1px solid var(--dsw-alias-border-l2)}
          .dshWorkDeliverableFileIcon{display:grid;place-items:center;flex:none;width:26px;height:26px;border-radius:6px;background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-secondary)}
          .dshWorkDeliverableFileBody{display:flex;flex-direction:column;gap:2px;flex:1;min-width:0}
          .dshWorkDeliverableFileName{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
          .dshWorkDeliverableFileMessage{color:var(--dsw-alias-state-error-primary);font-size:12px;line-height:17px;overflow-wrap:anywhere}
          .dshWorkDeliverableFileStatus{flex:none;max-width:45%;color:var(--dsw-alias-label-tertiary);font-size:12px;line-height:20px;text-align:end}
          .dshWorkDeliverableFile[data-status=saved] .dshWorkDeliverableFileStatus{color:var(--dsw-alias-state-success-primary)}
          .dshWorkDeliverableFile[data-status=pending_approval] .dshWorkDeliverableFileStatus{color:var(--dsw-alias-state-warning-primary)}
          .dshWorkDeliverableFile[data-status=failed] .dshWorkDeliverableFileStatus{color:var(--dsw-alias-state-error-primary)}
          .dshWorkDeliverableSpace{padding:16px 16px 0}
          .dshWorkDeliverableLabel{display:block;margin-bottom:6px;font-size:12px;line-height:18px;color:var(--dsw-alias-label-secondary)}
          .dshWorkDeliverableSelect{box-sizing:border-box;width:100%;height:34px;padding:0 10px;border:1px solid var(--dsw-alias-border-l2);border-radius:8px;background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);font:inherit}
          .dshWorkDeliverableText{box-sizing:border-box;width:100%;height:34px;padding:0 10px;border:1px solid var(--dsw-alias-border-l2);border-radius:8px;background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);font:inherit}
          .dshWorkDeliverableNote{margin:6px 0 0;color:var(--dsw-alias-label-tertiary);font-size:12px;line-height:18px}
          .dshWorkDeliverableNoteError{color:var(--dsw-alias-state-error-primary)}
          .dshWorkDeliverableNoteMuted{opacity:.85}
          .dshWorkDeliverableSearch{display:flex;gap:6px;margin-top:8px}
          .dshWorkDeliverableSearch input{box-sizing:border-box;flex:1;min-width:0;height:32px;padding:0 10px;border:1px solid var(--dsw-alias-border-l2);border-radius:8px;background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);font:inherit;font-size:13px}
          .dshWorkDeliverableSearch button{flex:none;height:32px;padding:0 12px;border:1px solid var(--dsw-alias-border-l2);border-radius:8px;background:transparent;color:var(--dsw-alias-label-secondary);font:inherit;font-size:13px;cursor:pointer}
          .dshWorkDeliverableSearch button:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-primary)}
          .dshWorkDeliverableSummary{margin:12px 16px 0;color:var(--dsw-alias-label-secondary);font-size:12px;line-height:18px}
          .dshWorkDeliverableFooter{display:flex;align-items:center;flex-wrap:wrap;gap:10px;padding:14px 16px 16px}
          .dshWorkDeliverableFooterNote{flex:1;min-width:0;color:var(--dsw-alias-label-tertiary);font-size:12px;line-height:18px;overflow-wrap:anywhere}
          .dshWorkDeliverableFooterActions{display:flex;gap:8px;margin-left:auto}
          .dshWorkDeliverableLink{border:0;background:transparent;color:var(--dsw-alias-state-business-primary);font:inherit;font-size:13px;cursor:pointer;padding:0 2px;white-space:nowrap}
          .dshWorkDeliverableLink:hover{text-decoration:underline}
          .dshWorkDeliverableDialog{width:min(640px,100%);max-height:100%;padding:0;gap:0;border:1px solid var(--dsw-alias-border-l2);border-radius:16px;background:var(--dsw-alias-bg-layer-2)}
          .dshWorkDeliverableDialogHeader{display:flex;align-items:flex-start;gap:12px;flex:none;padding:14px 16px;border-bottom:1px solid var(--dsw-alias-border-l2);font-weight:600}
          .dshWorkDeliverableDialogHeader .dshWorkDeliverableHeading{flex:1;min-width:0;padding:0}
          .dshWorkDeliverableDialogHeader .dshWorkDeliverableTitle h2{font-size:16px;line-height:24px}
          .dshWorkDeliverableDialogHeader button{display:grid;place-items:center;flex:none;width:28px;height:28px;margin-top:-2px;border:0;border-radius:6px;background:transparent;color:var(--dsw-alias-label-tertiary);font:inherit;font-size:20px;cursor:pointer}
          .dshWorkDeliverableDialogHeader button:hover{background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-primary)}
          .dshWorkDeliverableDialogBody{min-height:0;overflow:auto}
          .dshWorkDeliverableDialog .dshWorkDeliverableCard{border:0;border-radius:0;background:transparent}
          .dshWorkDeliverableFileAction{display:grid;place-items:center;box-sizing:border-box;flex:none;width:28px;height:28px;padding:6px;border:0;border-radius:var(--dsw-radius-sm);background:transparent;color:var(--dsw-alias-label-secondary);cursor:pointer}
          .dshWorkDeliverableFileAction:hover{color:var(--dsw-alias-label-primary);background:var(--dsw-alias-interactive-bg-hover)}
          .dshWorkDeliverableFileAction:focus-visible,.dshWorkDeliverableCard button:focus-visible,.dshWorkDeliverableCard select:focus-visible,.dshWorkDeliverableCard input:focus-visible{outline:2px solid var(--dsw-alias-state-business-primary);outline-offset:2px}
          .dshWorkDeliverableToolStatus{display:flex;align-items:center;gap:8px;padding:8px 0;color:var(--dsw-alias-label-secondary);font-size:13px}
          @media(max-width:575px){.dshWorkDeliverableFooter{align-items:stretch}.dshWorkDeliverableFooterActions{width:100%;justify-content:flex-end}.dshWorkDeliverableFileStatus{max-width:50%}}
        `
        document.head.appendChild(style)
        return () => style.remove()
      })
    }

    /** Consume successful-turn facts independently of the selected conversation and animation frames. */
    function installWorkCompletionNotifications(ctx, navigation) {
      const bridge = window.dshDesktopNotifications
      if (!bridge) return
      ctx.effect(() => {
        const observed = new Map()
        const startedAt = Date.now()
        const report = () => {
          const list = ctx.sessions.list.getSnapshot()
          // Completion projections arrive independently of catalog metadata. Work
          // notifications follow those facts even while the catalog loads or fails.
          for (const [id, projection] of Object.entries(list.projectionsBySession)) {
            const completion = projection.values.desktopWorkCompletion
            if (!completion) continue
            const previous = observed.get(id)
            observed.set(id, Math.max(previous ?? 0, completion.count))
            // Baselines carry history. A first read can also contain a fast task completed since subscription.
            if (previous === undefined ? completion.count === 0 || completion.time < startedAt : completion.count <= previous) continue
            void bridge.completed({ sessionId: id, turn: completion.turn, seq: completion.seq,
              count: previous === undefined ? 1 : completion.count - previous }).catch(error => {
              console.error('[desktop-notification] completion delivery failed', error)
            })
          }
        }
        const unsubscribe = ctx.sessions.list.subscribe(report)
        report()
        const unclick = bridge.onClicked(sessionId => {
          navigation.select('work')
          ctx.uiWorkspace.openSession(sessionId)
        })
        return () => { unsubscribe(); unclick(); observed.clear() }
      })
    }

    /**
     * Desktop UI layer. These values are the product's shell, not an optional
     * skin: the client UI plugin is mounted in every profile, so the card
     * layout, tokens and surfaces apply without a separate plugin row.
     */
    const both = value => ({ light: value, dark: value })
    const UI_TOKENS = {
      '--dsw-radius-xs': both('6px'),
      '--dsw-radius-sm': both('10px'),
      '--dsw-radius-md': both('12px'),
      '--dsw-radius-lg': both('16px'),
      '--dsw-radius-xl': both('16px'),
      '--dsw-radius-panel': both('24px'),
      '--dsw-alias-button-primary-fill': both('var(--dsw-static-blue-500)'),
      '--dsw-alias-button-primary-hover': {
        light: 'var(--dsw-static-blue-600)',
        dark: 'var(--dsw-static-blue-400)'
      },
      '--dsw-alias-label-primary-foreground': both('var(--dsw-static-neutral-bluish-00)'),
      '--dsw-specific-bubble': {
        light: 'var(--dsw-static-neutral-bluish-00)',
        dark: 'var(--dsw-static-neutral-bluish-850)'
      },
      '--dsw-specific-input-major': {
        light: 'var(--dsw-static-neutral-bluish-00)',
        dark: 'var(--dsw-static-neutral-bluish-850)'
      }
    }

    /*
     * Structural selectors use stable data hooks wherever the host provides
     * them. The hash-suffixed module classes are pinned by the locked 0.2.1-rc.2
     * packages and match upstream 0.2.2, so they stay aligned with DSH Desktop.
     * `data-dsh-sidebar-new-session` is not in the 0.2.1 sidebar patch, so the
     * new-session card uses the pinned module class instead of that later hook.
     */
    const UI_STYLE = `
      /* Utilities own their button layout; leave other contributions unconstrained. */
      [data-dsh-desktop-utilities] {
        display:flex; align-items:center; flex-wrap:wrap; gap:4px; padding:4px;
      }
      [data-dsh-desktop-utilities][data-wide="false"] { flex-direction:column; padding-inline:0; }
      [data-dsh-desktop-utilities] button {
        box-sizing:border-box; appearance:none; -webkit-appearance:none;
        display:inline-flex; align-items:center; justify-content:center; flex:none;
        width:32px; height:32px; padding:0; border:0; border-radius:8px;
        background:transparent; color:var(--dsw-alias-label-secondary); font:inherit; cursor:pointer;
      }
      [data-dsh-desktop-utilities] button:hover:not(:disabled) {
        background:var(--dsw-alias-bg-layer-2); color:var(--dsw-alias-label-primary);
      }
      [data-dsh-desktop-utilities] button:focus-visible {
        outline:2px solid var(--dsw-alias-state-business-primary); outline-offset:2px;
      }
      [data-dsh-desktop-utilities] button:disabled { opacity:.5; cursor:wait; }
      [data-dsh-desktop-utilities] [role=alert] {
        flex-basis:100%; min-width:0; overflow-wrap:anywhere; font-size:12px;
        color:var(--dsw-alias-label-primary);
      }
      /* App shell: the frame owns scrolling; never expose document scrollbars. */
      html, body {
        overflow: hidden;
      }
      body[data-dsh-desktop-ui="dsh"] {
        --dsk-shell-top: calc(var(--dsh-windows-titlebar-height, 0px) + 10px);
        --dsk-shell-column-gap: 12px;
        --dsk-card-radius: 24px;
        --dsk-card-border: 1px solid var(--dsw-alias-border-l2);
        --dsk-card-shadow: 0 1px 2px rgb(0 0 0 / 0.04), 0 12px 32px -24px rgb(0 0 0 / 0.30);
        --dsk-main-shadow: 0 2px 6px rgb(0 0 0 / 0.10), 0 8px 24px rgb(0 0 0 / 0.12);
        --dsk-card-surface: var(--dsw-alias-bg-layer-1);
        --dsk-page-surface: var(--dsw-alias-bg-module-platform);
        --dsk-content-surface: color-mix(in srgb, var(--dsk-card-surface) 25%, var(--dsk-page-surface));
        --dsk-sidebar-surface: color-mix(in oklab, var(--dsk-content-surface) 97.5%, black);
        background: var(--dsk-sidebar-surface);
      }
      /* Keep space for the macOS caption inside the sidebar, not outside the panels. */
      html[data-platform="darwin"]:not([data-fullscreen="true"]) body[data-dsh-desktop-ui="dsh"] {
        --dsk-shell-top: calc(var(--dsh-frame-top-clearance, 48px) + 10px);
      }

      /* Shell ground and inset panels. */
      body[data-dsh-desktop-ui="dsh"] .pI_x6G_frame {
        background: var(--dsk-sidebar-surface);
        padding: var(--dsk-shell-top) 12px 12px;
        column-gap: var(--dsk-shell-column-gap);
      }
      html[data-platform="darwin"] body[data-dsh-desktop-ui="dsh"] {
        --dsk-shell-column-gap: 0px;
      }
      html[data-platform="darwin"] body[data-dsh-desktop-ui="dsh"] .pI_x6G_frame {
        box-sizing: border-box;
        padding: 0;
      }
      /* With the sidebar collapsed, reserve the caption vertically rather than
         pushing a whole native conversation to the right of its opener. */
      html[data-platform="darwin"] body[data-dsh-desktop-ui="dsh"]:not([data-dsh-workspace-scene]) .pI_x6G_frame:has(> [data-shell-leading])
      .dshModes:not(:has(> .dshModesHeader, > [data-dsh-bot-sidebar-toggle])) > #dsh-panel-chat {
        margin-block-start: var(--dsh-frame-top-clearance, 48px);
      }
      html[data-platform="darwin"]:not([data-fullscreen="true"]) body[data-dsh-desktop-ui="dsh"]:not([data-dsh-workspace-scene])
      .pI_x6G_frame [data-dsh-sidebar-root] {
        padding-block-start: var(--dsk-shell-top);
      }
      /* Work owns the empty caption strip. Chat and module pages draw their
         own top row in a native view, where controls need pointer input. */
      html[data-platform="darwin"]:not([data-fullscreen="true"]) body[data-dsh-desktop-ui="dsh"]:not([data-dsh-workspace-scene])
      .pI_x6G_frame:not(:has(.dshModes > :is(.dshModesHeader, #dsh-panel-chat:not([hidden]))))::before {
        content: "";
        position: absolute;
        inset: 0 0 auto 88px;
        height: var(--dsk-shell-top);
        -webkit-app-region: drag;
      }
      /* Reuse the sidebar's toggle while expanded and shell.leading when collapsed. */
      html[data-platform="darwin"] body[data-dsh-desktop-ui="dsh"] .pI_x6G_frame:not([data-sidebar-collapsed]) .hHd-Xa_topStrip {
        position: fixed;
        z-index: 16;
        top: 11px;
        left: 88px;
        width: 28px;
        height: 28px;
        margin: 0;
        padding: 0;
        justify-content: center;
        -webkit-app-region: no-drag;
      }
      html[data-platform="darwin"] body[data-dsh-desktop-ui="dsh"] .pI_x6G_frame[data-sidebar-collapsed] .hHd-Xa_topStrip {
        display: none;
      }
      /* In a regular window the title bar supplies both controls. */
      html[data-platform="darwin"]:not([data-fullscreen="true"]) body[data-dsh-desktop-ui="dsh"] .pI_x6G_frame[data-sidebar-collapsed] [data-dsh-sidebar-root] > .hHd-Xa_newSession {
        display: none;
      }
      html[data-platform="darwin"] body[data-dsh-desktop-ui="dsh"]:not([data-dsh-workspace-scene="chat"]) .pI_x6G_frame[data-sidebar-collapsed] [data-dsh-sidebar-wide="false"] {
        inline-size: 100%;
        padding: 8px 9px 6px;
      }
      html[data-platform="darwin"]:not([data-fullscreen="true"]) body[data-dsh-desktop-ui="dsh"]:not([data-dsh-workspace-scene="chat"])
      .pI_x6G_frame[data-sidebar-collapsed] [data-dsh-sidebar-wide="false"] {
        padding-block-start: var(--dsk-shell-top);
      }
      /* Fullscreen keeps a sidebar toggle outside the hover preview. */
      html[data-platform="darwin"][data-fullscreen="true"] body[data-dsh-desktop-ui="dsh"] [data-dsh-sidebar-root] {
        position: relative;
      }
      html[data-platform="darwin"][data-fullscreen="true"] body[data-dsh-desktop-ui="dsh"] .pI_x6G_frame:not([data-sidebar-collapsed]) .hHd-Xa_topStrip {
        position: absolute;
        inset: 11px 12px auto auto;
      }
      html[data-platform="darwin"][data-fullscreen="true"] body[data-dsh-desktop-ui="dsh"] .pI_x6G_frame:not([data-sidebar-collapsed]) [data-dsh-sidebar-root] > .hHd-Xa_newSession {
        margin-right: 38px;
      }
      html[data-platform="darwin"][data-fullscreen="true"] body[data-dsh-desktop-ui="dsh"] .pI_x6G_frame[data-sidebar-collapsed] {
        --dsh-frame-leading-clearance: 84px;
      }
      html[data-platform="darwin"][data-fullscreen="true"] body[data-dsh-desktop-ui="dsh"] .pI_x6G_frame[data-sidebar-collapsed]:not([data-dsh-sidebar-preview]) .hHd-Xa_topStrip {
        display: flex;
        justify-content: center;
        height: 34px;
        margin: 0 0 8px;
        padding: 0;
        opacity: 1;
        -webkit-app-region: no-drag;
      }
      html[data-platform="darwin"][data-fullscreen="true"] body[data-dsh-desktop-ui="dsh"] .hHd-Xa_topStrip .hHd-Xa_railMark {
        display: none;
      }
      html[data-platform="darwin"][data-fullscreen="true"] body[data-dsh-desktop-ui="dsh"] .hHd-Xa_topStrip .hHd-Xa_panelIcon {
        display: inline;
      }
      body[data-dsh-desktop-ui="dsh"] .pI_x6G_sidebarCol {
        background: var(--dsk-sidebar-surface);
        border: var(--dsk-card-border);
        border-radius: var(--dsk-card-radius);
        box-shadow: var(--dsk-card-shadow);
        overflow: hidden;
      }
      html[data-platform="darwin"] body[data-dsh-desktop-ui="dsh"] .pI_x6G_sidebarCol {
        display: flex;
        justify-content: flex-end;
        border: 0;
        border-start-end-radius: 0;
        border-end-end-radius: 0;
        box-shadow: none;
      }
      html[data-platform="darwin"] body[data-dsh-desktop-ui="dsh"] .pI_x6G_sidebarCol > [data-dsh-sidebar-root] { flex: none; }
      html[data-platform="darwin"]:not([data-fullscreen="true"]) body[data-dsh-desktop-ui="dsh"]
      .pI_x6G_frame:not([data-sidebar-collapsed]) > .pI_x6G_sidebarCol {
        position: relative;
      }
      html[data-platform="darwin"]:not([data-fullscreen="true"]) body[data-dsh-desktop-ui="dsh"]:not([data-dsh-workspace-scene])
      .pI_x6G_frame:not([data-sidebar-collapsed]) > .pI_x6G_sidebarCol::before {
        content: "";
        position: absolute;
        inset: 0 4px auto 120px;
        block-size: var(--dsh-frame-top-clearance, 48px);
        -webkit-app-region: drag;
      }
      /* DS Bot replaces the collapsed Harness rail with its own docked card. */
      body[data-dsh-desktop-ui="dsh"]:has(> .bt-leftcol:is([data-left="open"], [data-left="rail"]):not([data-leaving], [aria-hidden="true"], [hidden]))
      .pI_x6G_frame[data-sidebar-collapsed] > .pI_x6G_sidebarCol {
        visibility: hidden;
      }
      html[data-platform="darwin"] body[data-dsh-desktop-ui="dsh"]:not([data-dsh-workspace-scene])
      .pI_x6G_frame[data-sidebar-collapsed]:not([data-dsh-sidebar-preview]) > .pI_x6G_sidebarCol {
        visibility: hidden;
      }
      html[data-platform="darwin"] body[data-dsh-desktop-ui="dsh"]:not([data-dsh-workspace-scene])
      .pI_x6G_frame[data-dsh-sidebar-preview] > .pI_x6G_sidebarCol {
        position: absolute;
        inset-block: 0;
        inset-inline-start: 0;
        grid-area: auto;
        margin-block: 46px 10px;
        margin-inline-start: 8px;
        z-index: 14;
        box-sizing: border-box;
        max-inline-size: calc(100vw - 16px);
        border: var(--dsk-card-border);
        border-radius: var(--dsk-card-radius);
        box-shadow: var(--dsw-elevation-panel);
      }
      @media (prefers-reduced-motion: no-preference) {
        html[data-platform="darwin"] body[data-dsh-desktop-ui="dsh"] .pI_x6G_frame:not([data-dragging], [data-rightbar-instant], [data-rightbar-fullscreen]),
        html[data-platform="darwin"] body[data-dsh-desktop-ui="dsh"] .pI_x6G_frame[data-animating]:not([data-dragging]) {
          transition: grid-template-columns 150ms cubic-bezier(.25,.75,.25,1);
        }
        html[data-platform="darwin"] body[data-dsh-desktop-ui="dsh"]:not([data-dsh-workspace-scene])
        .pI_x6G_frame[data-sidebar-collapsed]:not([data-dsh-sidebar-preview]) > .pI_x6G_sidebarCol {
          transition: visibility 0s linear 150ms;
          pointer-events: none;
        }
        html[data-platform="darwin"] body[data-dsh-desktop-ui="dsh"] .pI_x6G_frame[data-animating] .hHd-Xa_fading > * {
          opacity: 1;
          transition: none;
        }
        html[data-platform="darwin"] body[data-dsh-desktop-ui="dsh"]:not([data-dsh-workspace-scene])
        .pI_x6G_frame[data-dsh-sidebar-preview] > .pI_x6G_sidebarCol {
          translate: 0 0;
          transition: translate 200ms cubic-bezier(0.2, 0.7, 0.2, 1);
        }
        html[data-platform="darwin"] body[data-dsh-desktop-ui="dsh"]:not([data-dsh-workspace-scene])
        .pI_x6G_frame[data-sidebar-collapsed]:is(:not([data-dsh-sidebar-preview]), [data-dsh-sidebar-preview-closing]) > .pI_x6G_sidebarCol {
          translate: calc(-100% - 8px) 0;
        }
      }
      html[data-platform="darwin"] body[data-dsh-desktop-ui="dsh"]:not([data-dsh-workspace-scene])
      .pI_x6G_frame[data-dsh-sidebar-preview] [data-dsh-sidebar-root] {
        max-inline-size: 100%;
        padding-block-start: 8px;
      }
      html[data-platform="darwin"] body[data-dsh-desktop-ui="dsh"]
      .pI_x6G_frame[data-dsh-sidebar-preview] [data-dsh-sidebar-root] > .hHd-Xa_newSession {
        display: none;
      }
      body[data-dsh-desktop-ui="dsh"]:has([data-dsh-bot-sidebar-toggle])
      :is([data-shell-leading], .bt-leftcol .bt-side-collapse, .bt-title-toggle) {
        display: none;
      }
      body[data-dsh-desktop-ui="dsh"]:has([data-dsh-bot-sidebar-toggle]) .pI_x6G_frame > .pI_x6G_sidebarCol {
        visibility: hidden;
      }
      [data-dsh-bot-sidebar-toggle] {
        position: fixed;
        z-index: 30;
        top: 11px;
        left: 88px;
        display: grid;
        place-items: center;
        width: 28px;
        height: 28px;
        padding: 0;
        border: 0;
        border-radius: var(--dsw-radius-sm);
        background: transparent;
        color: var(--dsw-alias-label-secondary);
        cursor: pointer;
        -webkit-app-region: no-drag;
      }
      [data-dsh-bot-sidebar-toggle]:hover { background: var(--dsw-alias-interactive-bg-hover); }
      [data-dsh-bot-sidebar-toggle]:focus-visible {
        outline: var(--dsw-focus-ring-width, 2px) solid var(--dsw-focus-ring-color, var(--dsw-alias-state-business-primary));
        outline-offset: -2px;
      }
      html[data-fullscreen="true"] [data-dsh-bot-sidebar-toggle] {
        top: calc(var(--dsk-shell-top) + 11px);
        left: calc(var(--dsh-bot-sidebar-width) - 28px);
      }
      html[data-fullscreen="true"] body:has(> .bt-leftcol[data-left="rail"]) [data-dsh-bot-sidebar-toggle] {
        left: 26px;
      }
      body[data-dsh-desktop-ui="dsh"]:has([data-dsh-bot-sidebar-toggle]) > .bt-leftcol[data-left="rail"] {
        /* DS Bot writes its own width inline. Match the Agent rail's 56px track. */
        width: 56px !important;
      }
      body[data-dsh-desktop-ui="dsh"]:has([data-dsh-bot-sidebar-toggle]) .bt-rail :is(.bt-row, .bt-agent, .bt-round, .bt-account, .bt-you) {
        width: 36px;
        height: 36px;
        min-height: 36px;
      }
      body[data-dsh-desktop-ui="dsh"]:has([data-dsh-bot-sidebar-toggle]) .bt-rail .bt-agent-ava {
        width: 30px;
        height: 30px;
      }
      body[data-dsh-desktop-ui="dsh"] .bt-rail .bt-rail-folder {
        width: 36px;
        height: 36px;
        border-radius: var(--dsw-radius-md);
        background: transparent;
        box-shadow: none;
      }
      body[data-dsh-desktop-ui="dsh"] .bt-rail .bt-rail-folder:is(:hover, [aria-current="page"]) {
        background: var(--dsw-alias-interactive-bg-hover);
      }
      .bt-leftcol[data-left="rail"]:has(.dshBotRailActions) .bt-leftcol-foot-rail > button.bt-round:first-child { display: none; }
      .dshBotRailActions { display: grid; gap: 8px; }
      .dshBotRailBackSeat { display: contents; }
      .dshBotRailActions button {
        display: grid;
        place-items: center;
        width: 36px;
        height: 36px;
        padding: 0;
        border: 0;
        border-radius: var(--dsw-radius-md);
        background: transparent;
        color: var(--dsw-alias-label-primary);
        cursor: pointer;
      }
      .dshBotRailActions button:hover { background: var(--dsw-alias-interactive-bg-hover); }
      .dshBotRailActions button:focus-visible {
        outline: var(--dsw-focus-ring-width, 2px) solid var(--dsw-focus-ring-color, var(--dsw-alias-state-business-primary));
        outline-offset: -2px;
      }
      html[data-fullscreen="true"] body[data-dsh-desktop-ui="dsh"]:has([data-dsh-bot-sidebar-toggle]) > .bt-leftcol[data-left="rail"] {
        padding-top: 50px;
      }
      html[data-fullscreen="true"] body[data-dsh-desktop-ui="dsh"]:has([data-dsh-bot-sidebar-toggle])
      .bt-leftcol .bt-side-top {
        padding-inline-end: 40px;
      }
      body[data-dsh-desktop-ui="dsh"] [data-dsh-sidebar-root] {
        background: transparent;
      }
      /* The session list is the flexible part; the account/settings slot
         stays at the bottom of the bounded sidebar card. */
      html[data-platform="darwin"] body[data-dsh-desktop-ui="dsh"] .pI_x6G_sidebarCol,
      html[data-platform="darwin"] body[data-dsh-desktop-ui="dsh"] .pI_x6G_sidebarCol [data-dsh-sidebar-root] {
        min-height: 0;
      }
      html[data-platform="darwin"] body[data-dsh-desktop-ui="dsh"] [data-dsh-sidebar-root] .hHd-Xa_regionArea {
        flex: 1 1 0;
        min-height: 0;
      }
      body[data-dsh-desktop-ui="dsh"] .dshModes .pI_x6G_centerCol {
        background: var(--dsk-content-surface);
        border: 0;
        border-radius: var(--dsk-card-radius);
        box-shadow: var(--dsk-main-shadow);
        overflow: hidden;
      }
      /*
       * Bisheng mounts 'desktop.mode.content' instead of the stock center column,
       * so chat and work share this panel. It is the visible card: the native
       * enterprise chat view is rounded to the inner radius reported from here.
       */
      body[data-dsh-desktop-ui="dsh"] .dshModes {
        box-sizing: border-box;
        margin-left: var(--dsh-plugin-rail-inset, 0px);
        width: calc(100% - var(--dsh-plugin-rail-inset, 0px));
        background: var(--dsk-content-surface);
        border: 0;
        border-radius: var(--dsk-card-radius);
        box-shadow: var(--dsk-main-shadow);
        overflow: hidden;
      }
      html[data-platform="darwin"] body[data-dsh-desktop-ui="dsh"]
      .dshModes {
        position: relative;
        z-index: 1;
      }
      /* Work mode nests the stock center column; the mode panel already carries the card. */
      body[data-dsh-desktop-ui="dsh"] .dshModes[data-dsh-workspace-dock] {
        background: var(--dsk-page-surface);
        border-radius: 0;
        box-shadow: none;
      }
      body[data-dsh-desktop-ui="dsh"]:not(:where([data-dsh-workspace-scene=chat])) .dshModes .pI_x6G_centerCol {
        background: transparent;
        border: 0;
        border-radius: 0;
        box-shadow: none;
      }
      /* The outer card already reserves DS Bot's left column. Preserve its
         right-side adjustments, but don't indent the nested Work column twice. */
      /* DS Bot also animates the inner left margin. The shared card drives
         that edge; keep only the plugin's right-side transition. */
      body[data-dsh-desktop-ui="dsh"] .dshModes[data-dsh-plugin-rail-inset] .dshWorkContent > .pI_x6G_centerCol {
        margin-left: 0 !important;
        transition-property: margin-right;
      }

      /* @copylee/dsh-image-gen uses its own accent by default. Bridge its
         gallery colors to the desktop theme without changing plugin settings. */
      body[data-dsh-desktop-ui="dsh"] .dig-root {
        --dig-accent: var(--dsw-alias-button-primary-fill);
        --dig-accent-ink: var(--dsw-alias-label-primary-foreground);
        --dig-focus: var(--dsw-alias-state-business-primary);
      }
      body[data-dsh-desktop-ui="dsh"] .dig-root .dig-btn-primary:hover:not(:disabled) {
        background: var(--dsw-alias-button-primary-hover);
      }

      /* DS Bot supplies its own sidebar and chat controls. Keep their behavior,
         but use the same card and theme roles as the ordinary Agent shell. */
      body[data-dsh-desktop-ui="dsh"] :is(.bt-leftcol, .dshModes[data-dsh-plugin-rail-inset] .dshWorkContent) {
        --bt-font: var(--dsw-font-family, system-ui, sans-serif);
        --bt-main: var(--dsk-content-surface);
        --bt-card: var(--dsk-card-surface);
        --bt-sidebar: var(--dsk-sidebar-surface);
        --bt-ink: var(--dsw-alias-label-primary);
        --bt-ink-2: var(--dsw-alias-label-secondary);
        --bt-ink-3: var(--dsw-alias-label-tertiary);
        --bt-line: var(--dsw-alias-border-l1);
        --bt-line-2: var(--dsw-alias-border-l2);
        --bt-hover: var(--dsw-alias-interactive-bg-hover);
        --bt-active: var(--dsw-alias-interactive-bg-hover-solid);
        --bt-bubble: var(--dsw-alias-bg-layer-2);
        --bt-user: var(--dsw-specific-bubble);
        --bt-user-ink: var(--dsw-alias-label-primary);
        --bt-accent: var(--dsw-alias-button-primary-fill);
        --bt-accent-ink: var(--dsw-alias-label-primary-foreground);
      }
      body[data-dsh-desktop-ui="dsh"] > .bt-leftcol[data-left] {
        left: 12px;
        top: var(--dsk-shell-top);
        bottom: 12px;
        --bt-lc-clear: 0px;
        background: var(--dsk-sidebar-surface);
        border: 0;
        border-radius: var(--dsk-card-radius);
        box-shadow: 3px 0 14px rgb(0 0 0 / 0.10);
      }
      html[data-platform="darwin"] body[data-dsh-desktop-ui="dsh"] > .bt-leftcol[data-left] {
        inset-block: 0;
        left: 0;
        border-start-end-radius: 0;
        border-end-end-radius: 0;
      }
      html[data-platform="darwin"] body[data-dsh-desktop-ui="dsh"] > .bt-leftcol:is([data-left="open"], [data-left="rail"]):not([data-leaving]) {
        --bt-leftcol-fill: var(--dsk-sidebar-surface);
        z-index: 0;
        box-shadow: none;
      }
      html[data-platform="darwin"] body[data-dsh-desktop-ui="dsh"]
      .bt-leftcol[data-left="open"] .bt-side-top .bt-side-heading:has(:is(.bt-workbench-back, .dshBotSidebarBack)) {
        position: static;
        block-size: auto;
        min-block-size: 28px;
        padding-inline: 0;
        border: 0;
        background: transparent;
        -webkit-app-region: no-drag;
      }
      html[data-platform="darwin"]:not([data-fullscreen="true"]) body[data-dsh-desktop-ui="dsh"]
      > .bt-leftcol[data-left="open"]:has(:is(.bt-workbench-back, .dshBotSidebarBack)) {
        --bt-lc-clear: calc(var(--dsh-frame-top-clearance, 48px) - 10px);
      }
      html[data-platform="darwin"]:not([data-fullscreen="true"]) body[data-dsh-desktop-ui="dsh"]
      > .bt-leftcol[data-left="open"]:has(:is(.bt-workbench-back, .dshBotSidebarBack))::before {
        content: "";
        position: absolute;
        inset: 0 4px auto 88px;
        block-size: var(--bt-lc-clear);
        -webkit-app-region: drag;
      }
      html[data-platform="darwin"]:not([data-fullscreen="true"]) body[data-dsh-desktop-ui="dsh"] > .bt-leftcol[data-left] {
        --bt-lc-clear: var(--dsk-shell-top);
      }
      body[data-dsh-desktop-ui="dsh"] .dshWorkContent :is(.bt-pane, .bt-rightcol) { border: 0; }
      body[data-dsh-desktop-ui="dsh"] .bt-leftcol .bt-leftcol-foot {
        border-top: 1px solid var(--dsw-alias-border-l1);
      }
      /* Center both steps in the available pane, retaining the plugin's
         sidebar offset. Only the card, not the entire row, intercepts input. */
      body[data-dsh-desktop-ui="dsh"] .bt-pane:has(> :is(.bt-newchat, .bt-create)[role="dialog"]) {
        top: calc(var(--dsk-shell-top) + 24px);
        right: 0;
        bottom: auto;
        justify-content: center;
        box-sizing: border-box;
        padding: 0 12px;
        background: transparent;
        pointer-events: none;
      }
      body[data-dsh-desktop-ui="dsh"] .bt-pane > :is(.bt-newchat, .bt-create)[role="dialog"] {
        flex: 0 1 560px;
        max-width: 100%;
        max-height: calc(100dvh - var(--dsk-shell-top) - 36px);
        overflow: auto;
        box-sizing: border-box;
        background: var(--dsk-card-surface);
        border: var(--dsk-card-border);
        border-radius: var(--dsw-radius-lg);
        box-shadow: 0 2px 5px rgb(0 0 0 / 0.08), 0 16px 40px rgb(0 0 0 / 0.16);
        pointer-events: auto;
        -webkit-app-region: no-drag;
      }
      body[data-dsh-desktop-ui="dsh"] .bt-pane > .bt-create[role="dialog"] {
        max-height: min(76dvh, calc(100dvh - var(--dsk-shell-top) - 60px));
        overflow: hidden;
      }
      body[data-dsh-desktop-ui="dsh"] .bt-pane > .bt-create[role="dialog"] > .bt-create-head {
        flex: none;
      }
      body[data-dsh-desktop-ui="dsh"] .bt-pane > .bt-create[role="dialog"] > .bt-create-body {
        min-height: 0;
        padding: 16px;
      }
      body[data-dsh-desktop-ui="dsh"] .bt-pane > .bt-create[role="dialog"] > .bt-create-body > .bt-create-card {
        align-self: flex-start;
        max-width: 100%;
        padding-bottom: 12px;
        box-sizing: border-box;
      }
      body[data-dsh-desktop-ui="dsh"] .bt-newchat[role="dialog"] .bt-to {
        padding: 8px 12px;
      }
      body[data-dsh-desktop-ui="dsh"] .bt-newchat[role="dialog"] .bt-to input {
        min-width: 0;
      }
      body[data-dsh-desktop-ui="dsh"] .bt-newchat[role="dialog"] .bt-drop {
        position: static;
        width: auto;
        max-height: min(280px, 38dvh);
        margin: 8px;
        background: var(--dsk-content-surface);
        border-color: var(--dsw-alias-border-l2);
        backdrop-filter: none;
        box-shadow: none;
      }
      body[data-dsh-desktop-ui="dsh"] .bt-leftcol :is(.bt-round, .bt-tile),
      body[data-dsh-desktop-ui="dsh"] .dshModes[data-dsh-plugin-rail-inset] .bt-pill {
        border-radius: var(--dsw-radius-sm);
      }
      body[data-dsh-desktop-ui="dsh"] .dshModes[data-dsh-plugin-rail-inset] .bt-pill {
        background: var(--dsk-card-surface);
        border: var(--dsk-card-border);
        box-shadow: none;
        backdrop-filter: none;
      }
      body[data-dsh-desktop-ui="dsh"] .dshModes[data-dsh-plugin-rail-inset] :is(.bt-bubble, .bt-ububble) {
        border: 1px solid var(--dsw-alias-border-l1);
        border-radius: var(--dsw-radius-xl);
      }

      /* Sidebar navigation: quiet rows, blue pill for the active page. */
      body[data-dsh-desktop-ui="dsh"] [data-dsh-sidebar-root] .hHd-Xa_panelRow {
        border-radius: 10px;
        color: var(--dsw-alias-label-secondary);
        transition: background-color .15s var(--ds-ease-in-out), color .15s var(--ds-ease-in-out);
      }
      body[data-dsh-desktop-ui="dsh"] [data-dsh-sidebar-root] .hHd-Xa_panelRow:hover {
        background: var(--dsw-alias-interactive-bg-hover);
        color: var(--dsw-alias-label-primary);
      }
      body[data-dsh-desktop-ui="dsh"] [data-dsh-sidebar-root] .hHd-Xa_panelRow[aria-current="page"] {
        background: var(--dsw-static-blue-500);
        color: var(--dsw-static-neutral-bluish-00);
      }
      body[data-dsh-desktop-ui="dsh"] [data-dsh-sidebar-root] .hHd-Xa_panelRow[aria-current="page"] svg {
        color: currentColor;
      }
      body[data-dsh-desktop-ui="dsh"] .hHd-Xa_newSession {
        background: var(--dsk-card-surface);
        border: 1px solid var(--dsw-alias-border-l2);
        border-radius: 12px;
        box-shadow: 0 1px 1px rgb(0 0 0 / 0.03);
      }
      body[data-dsh-desktop-ui="dsh"] .hHd-Xa_newSession:hover {
        background: var(--dsw-alias-interactive-bg-hover);
      }
      body[data-dsh-desktop-ui="dsh"] [data-dsh-workbench-switcher] {
        background: var(--dsk-page-surface);
        border-radius: 10px;
        padding: 2px;
      }
      body[data-dsh-desktop-ui="dsh"] [data-dsh-sidebar-settings] {
        border-top: 1px solid var(--dsw-alias-border-l1);
        margin-top: 4px;
        padding-top: 6px;
      }

      /* Use the same gray surface across the conversation and its host card. */
      body[data-dsh-desktop-ui="dsh"] .wSkVaW_root {
        background: var(--dsk-content-surface);
      }
      body[data-dsh-desktop-ui="dsh"] [class*="_bubble_"]:not([data-side]):not([data-portal]) {
        border: 1px solid var(--dsw-alias-border-l1);
        border-radius: 16px;
        box-shadow: 0 1px 2px rgb(0 0 0 / 0.05);
      }

      /* Composer: white capsule with a soft contact shadow. */
      body[data-dsh-desktop-ui="dsh"] [data-composer-card] {
        background: var(--dsk-card-surface);
        border: 1px solid var(--dsw-alias-border-l2);
        border-radius: var(--dsk-card-radius);
        box-shadow: 0 1px 2px rgb(0 0 0 / 0.05), 0 18px 40px -28px rgb(0 0 0 / 0.38);
      }
      body[data-dsh-desktop-ui="dsh"] [data-composer-card]:focus-within {
        border-color: color-mix(in srgb, var(--dsw-static-blue-500) 45%, var(--dsw-alias-border-l2));
        box-shadow: 0 0 0 2px color-mix(in srgb, var(--dsw-static-blue-500) 10%, transparent), 0 18px 40px -28px rgb(0 0 0 / 0.38);
      }

      /* Thin scrollbars keep the card surface calm. */
      body[data-dsh-desktop-ui="dsh"] * {
        scrollbar-width: thin;
        scrollbar-color: var(--dsw-alias-scrollbar-bg-l2) transparent;
      }

      @media (prefers-reduced-motion: reduce) {
        body[data-dsh-desktop-ui="dsh"] [data-dsh-sidebar-root] .hHd-Xa_panelRow {
          transition: none;
        }
      }
    `

    const ENTERPRISE_NS = 'dsh-desktop-enterprise-entry'
    function EnterpriseEntry({ t }) {
      return React.createElement('a', {
        href: 'https://dshdesktop.com/zh/enterprise/', target: '_blank', rel: 'noopener noreferrer',
        'data-dsh-enterprise-entry': true
      }, t('learnMore'), React.createElement('span', { 'aria-hidden': true }, ' ↗'))
    }

    const REPAIR_NS = 'dsh-desktop-repair'
    function DesktopUtilityActions({ t, wide }) {
      const [busy, setBusy] = React.useState(false)
      // Internal messages are translated at render time; external diagnostics
      // remain verbatim instead of becoming a stale translated state string.
      const [error, setError] = React.useState(null)
      const [connected, setConnected] = React.useState(false)
      const mounted = React.useRef(true)
      React.useEffect(() => {
        mounted.current = true
        const bridge = window.dshDesktop
        const unsubscribe = bridge?.onMobileStatus?.(status => {
          if (mounted.current) setConnected(status.connected === true)
        })
        void bridge?.getMobileStatus?.().then(status => {
          if (mounted.current) setConnected(status.connected === true)
        }).catch(() => { if (mounted.current) setError({ key: 'phoneFailed' }) })
        return () => { mounted.current = false; unsubscribe?.() }
      }, [t])
      const bridge = window.dshDesktop
      if (!bridge) return null
      const open = async (operation) => {
        if (busy) return
        setBusy(true); setError(null)
        try {
          const result = await operation()
          if (mounted.current && result?.ok === false) {
            setError(typeof result.error === 'string' && result.error !== ''
              ? { diagnostic: result.error }
              : { key: 'failed' })
          }
        } catch (reason) {
          if (mounted.current) setError({ diagnostic: reason instanceof Error ? reason.message : String(reason) })
        } finally { if (mounted.current) setBusy(false) }
      }
      const icon = (kind) => React.createElement('svg', {
        width: 18, height: 18, viewBox: '0 0 24 24', fill: 'none',
        stroke: 'currentColor', strokeWidth: 1.7, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true
      }, kind === 'phone'
        ? React.createElement(React.Fragment, null,
          React.createElement('rect', { x: 7, y: 2.75, width: 10, height: 18.5, rx: 2.25 }),
          React.createElement('path', { d: 'M10.2 5.5h3.6M10.5 18.35h3' }))
        : React.createElement('path', { d: 'M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-7.91 7.91a2.12 2.12 0 0 1-3-3l7.91-7.91a6 6 0 0 1 7.94-7.94z' }))
      return React.createElement('div', { 'data-dsh-desktop-utilities': true, 'data-wide': wide },
        typeof bridge.openRepairAgent === 'function' && React.createElement(Tooltip, {
          label: t(busy ? 'opening' : 'description'), side: 'top', align: 'end',
          portal: true, maxWidth: 280, delayMs: 0, focusDelayMs: 0
        }, React.createElement('button', {
          type: 'button', disabled: busy,
          'aria-label': t(busy ? 'opening' : 'open'), 'aria-description': t('description'), 'data-dsh-repair-entry': true,
          onClick: () => { void open(() => bridge.openRepairAgent()) }
        }, icon('repair'))),
        typeof bridge.openMobilePairing === 'function' && (wide || connected) && React.createElement('button', {
          type: 'button', disabled: busy, title: t(connected ? 'phoneManage' : 'phone'),
          'aria-label': t(connected ? 'phoneManage' : 'phone'), 'data-dsh-mobile-entry': true,
          onClick: () => { void open(() => bridge.openMobilePairing()) }
        }, icon('phone'), connected && React.createElement('span', { 'data-connected': true, 'aria-hidden': true })),
        error && React.createElement('span', { role: 'alert', 'data-dsh-utility-error': true }, error.key ? t(error.key) : error.diagnostic))
    }

    // The session-scope slot supplies Harness's public editor actions. Capture the
    // revision before IPC so an async suggestion can never overwrite a user's edit.
    function RepairDraft({ session, input, inputActions }) {
      const currentInput = React.useRef(input)
      currentInput.current = input
      React.useEffect(() => {
        const bridge = window.dshDesktop
        if (typeof bridge?.getRepairDraft !== 'function') return
        let alive = true
        const span = inputActions.captureInsertion()
        const empty = input.draft === '' && input.attachmentIds.length === 0 && input.phase === 'plain'
        void bridge.getRepairDraft(session.sessionId).then(async draft => {
          if (!alive || typeof draft?.token !== 'string') return
          const current = currentInput.current
          if (empty && current.draft === '' && current.attachmentIds.length === 0 && current.phase === 'plain' && typeof draft.text === 'string' && draft.text) {
            if (inputActions.insertText(draft.text, span)) inputActions.persistDraft()
          }
          await bridge.acknowledgeRepairDraft(session.sessionId, draft.token)
        }).catch(error => { console.warn('[desktop-repair] draft initialization failed', error) })
        return () => { alive = false }
      }, [session.sessionId, inputActions])
      return null
    }
    function applyRepair(ctx) {
      ctx.effect(() => ctx.locale.register(REPAIR_NS, {
        zh: { open: '进入维修模式', description: '维修 Agent：协助排查和修复问题。点击进入修复模式，描述问题后发送。', opening: '正在打开维修…', failed: '无法打开维修会话，请重试', phone: '连接手机', phoneManage: '管理手机连接', phoneFailed: '无法读取手机连接状态' },
        en: { open: 'Enter repair mode', description: 'Repair Agent helps diagnose and resolve problems. Click to enter repair mode, describe the issue, and send when ready.', opening: 'Opening repair…', failed: 'Could not open repair. Please retry.', phone: 'Connect phone', phoneManage: 'Manage phone connection', phoneFailed: 'Could not read phone connection status.' },
        ja: {"open": "修復モードに入る", "description": "修復 Agent が問題の診断と解決を支援します。修復モードに入り、問題を説明して送信してください。", "opening": "修復を開いています…", "failed": "修復を開けません。もう一度お試しください。", "phone": "スマートフォンを接続", "phoneManage": "スマートフォン接続を管理", "phoneFailed": "接続状態を取得できません。"},
        es: {"open": "Entrar en modo de reparación", "description": "El agente de reparación ayuda a diagnosticar y resolver problemas. Entre, describa el problema y envíelo cuando esté listo.", "opening": "Abriendo reparación…", "failed": "No se pudo abrir la reparación. Inténtelo de nuevo.", "phone": "Conectar teléfono", "phoneManage": "Administrar conexión del teléfono", "phoneFailed": "No se pudo consultar el estado de conexión."},
        fr: {"open": "Passer en mode réparation", "description": "L’agent de réparation aide à diagnostiquer et résoudre les problèmes. Entrez, décrivez le problème et envoyez-le.", "opening": "Ouverture de la réparation…", "failed": "Impossible d’ouvrir la réparation. Réessayez.", "phone": "Connecter un téléphone", "phoneManage": "Gérer la connexion du téléphone", "phoneFailed": "Impossible de lire l’état de connexion."},
        de: {"open": "Reparaturmodus öffnen", "description": "Der Reparatur-Agent hilft bei Diagnose und Fehlerbehebung. Öffnen Sie den Modus, beschreiben Sie das Problem und senden Sie es ab.", "opening": "Reparatur wird geöffnet…", "failed": "Reparatur konnte nicht geöffnet werden. Bitte erneut versuchen.", "phone": "Telefon verbinden", "phoneManage": "Telefonverbindung verwalten", "phoneFailed": "Verbindungsstatus konnte nicht gelesen werden."},
        ru: {"open": "Открыть режим восстановления", "description": "Агент восстановления помогает выявлять и устранять проблемы. Откройте режим, опишите проблему и отправьте сообщение.", "opening": "Открытие восстановления…", "failed": "Не удалось открыть восстановление. Повторите попытку.", "phone": "Подключить телефон", "phoneManage": "Управлять подключением телефона", "phoneFailed": "Не удалось получить состояние подключения."},
        pt: {"open": "Entrar no modo de reparo", "description": "O agente de reparo ajuda a diagnosticar e resolver problemas. Entre no modo, descreva o problema e envie quando estiver pronto.", "opening": "Abrindo reparo…", "failed": "Não foi possível abrir o reparo. Tente novamente.", "phone": "Conectar telefone", "phoneManage": "Gerenciar conexão do telefone", "phoneFailed": "Não foi possível consultar o estado da conexão."}
      }))
      const bridge = window.dshDesktop
      if (typeof bridge?.getRepairDraft === 'function') ctx.slots.inject('conversation.input.dock', () => ctx.slots.register({ name: 'conversation.input.dock', id: 'desktop-repair-draft' }, RepairDraft))
      if (typeof bridge?.openRepairAgent === 'function' || typeof bridge?.openMobilePairing === 'function') ctx.slots.inject('settings.launcher.action', () => ctx.slots.register({ name: 'settings.launcher.action', id: 'desktop-utilities', locale: REPAIR_NS, inject: () => ({ t: ctx.locale.bind(REPAIR_NS) }) }, DesktopUtilityActions))
    }

    // Ordinary http(s) clicks inside a conversation follow Settings → General → link opening.
    // Links outside that conversation, modifier clicks, the middle button, and explicit window.open stay with the browser.
    function readHttpLink(value, baseHref) {
      if (typeof value !== 'string' || value === '') return undefined
      try {
        const url = new URL(value, baseHref)
        if (url.protocol !== 'http:' && url.protocol !== 'https:') return undefined
        if (url.username !== '' || url.password !== '') return undefined
        return url.href
      } catch {
        return undefined
      }
    }

    function configuredLinkDestination(linkOpening, browserAvailable) {
      const opening = linkOpening === 'new-tab' ? 'new-tab' : 'sidebar'
      return opening === 'sidebar' && browserAvailable ? 'sidebar' : 'external'
    }

    function linkClickFollowsSetting(event, baseHref) {
      if (event.defaultPrevented || event.button !== 0) return undefined
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return undefined
      const target = event.target
      const anchor = target !== null && typeof target === 'object' && typeof target.closest === 'function'
        ? target.closest('a[href]')
        : undefined
      if (anchor === undefined || anchor === null || anchor.hasAttribute('download')) return undefined
      return readHttpLink(anchor.getAttribute('href'), baseHref)
    }

    function conversationSessionId(event) {
      const target = event.target
      const root = target !== null && typeof target === 'object' && typeof target.closest === 'function'
        ? target.closest('[data-conversation-session]')
        : undefined
      if (root === undefined || root === null || typeof root.getAttribute !== 'function') return undefined
      const sessionId = root.getAttribute('data-conversation-session')
      return typeof sessionId === 'string' && sessionId !== '' ? sessionId : undefined
    }

    function installConfiguredLinkClicks(ctx) {
      const forms = ctx.configForms
      const sidebar = ctx.sidebarRight
      const tabs = ctx.sidebarRightTabs
      if (forms === undefined || typeof forms.get !== 'function'
        || sidebar === undefined || typeof sidebar.openTabIn !== 'function'
        || tabs === undefined || typeof tabs.get !== 'function') return
      const settings = forms.get('ui-chat')
      if (settings === undefined || typeof settings.getSnapshot !== 'function') return
      ctx.effect(() => {
        if (typeof window.addEventListener !== 'function') return
        // Capture runs before a tool-row link stops the bubble, so search and fetch
        // links use the same setting as markdown. Stopping the event keeps chat
        // from opening the same address again and keeps the row from toggling.
        const onClick = (event) => {
          const url = linkClickFollowsSetting(event, window.location.href)
          if (url === undefined) return
          const sessionId = conversationSessionId(event)
          if (sessionId === undefined) return
          const linkOpening = settings.getSnapshot()?.value?.linkOpening
          const destination = configuredLinkDestination(linkOpening, tabs.get('browser') !== undefined)
          event.preventDefault()
          event.stopPropagation()
          if (destination === 'sidebar') {
            sidebar.openTabIn(sessionId, 'browser', { params: { url }, revealIfOpened: false })
            return
          }
          window.open(url, '_blank', 'noopener,noreferrer')
        }
        window.addEventListener('click', onClick, true)
        return () => window.removeEventListener('click', onClick, true)
      })
    }

    const inject = ['slots', 'locale', 'remote', 'remote.session', 'sessions', 'uiWorkspace', 'layout', 'theme']
    function apply(ctx) {
      if (typeof ctx.inject === 'function') {
        ctx.inject(['configForms', 'sidebarRight', 'sidebarRightTabs'], installConfiguredLinkClicks)
      }
      applyRepair(ctx)
      ctx.effect(() => ctx.locale.register(ENTERPRISE_NS, {
        zh: { learnMore: '了解企业版' }, en: { learnMore: 'Explore Enterprise' },
        ja: { learnMore: 'エンタープライズ版について' }, es: { learnMore: 'Conocer la edición empresarial' },
        fr: { learnMore: 'Découvrir la version entreprise' }, de: { learnMore: 'Enterprise-Version entdecken' },
        ru: { learnMore: 'Корпоративная версия' }, pt: { learnMore: 'Conhecer a versão empresarial' }
      }))
      const enterpriseText = ctx.locale.bind(ENTERPRISE_NS)
      ctx.slots.inject('settings.sidebar.footer', () => ctx.slots.register({
        name: 'settings.sidebar.footer', id: 'desktop-enterprise-entry', locale: ENTERPRISE_NS,
        inject: () => ({ t: enterpriseText })
      }, EnterpriseEntry))

      const themeStore = {
        subscribe: listener => ctx.on('theme/change', listener),
        snapshot: () => ctx.theme.getTheme().active.colorScheme
      }
      if (typeof document !== 'undefined' && document.querySelector?.('link[href="/desktop-workspace/workspace.css"]')) {
        ctx.effect(() => {
          const root = document.documentElement
          const before = root.classList.contains('dark')
          const sync = () => root.classList.toggle('dark', themeStore.snapshot() === 'dark')
          sync()
          const off = themeStore.subscribe(sync)
          return () => { off(); root.classList.toggle('dark', before) }
        }, 'desktop workspace: mirror the active Harness palette')
      }
      // Ship the card shell as the default UI: tokens stack over the active
      // palette through the theme registry, and the stylesheet is owned here.
      if (typeof ctx.inject === 'function') {
        ctx.inject(['theme'], scoped => {
          if (!scoped.theme || typeof scoped.theme.overrideTokens !== 'function' || typeof scoped.effect !== 'function') return
          scoped.effect(
            () => scoped.theme.overrideTokens('dsh-desktop-ui', UI_TOKENS),
            'desktop ui: theme tokens'
          )
        })
      }
      if (typeof document !== 'undefined' && document.body) {
        ctx.effect(() => {
          document.body.dataset.dshDesktopUi = 'dsh'
          return () => { delete document.body.dataset.dshDesktopUi }
        }, 'desktop ui: body scope')
      }
      ctx.effect(() => {
        const id = 'dsh-desktop-ui-style'
        if (document.getElementById(id) !== null) return
        const style = document.createElement('style')
        style.id = id
        style.dataset.pluginCss = 'dsh-desktop-client-ui'
        style.textContent = UI_STYLE
        document.head.appendChild(style)
        return () => style.remove()
      }, 'desktop ui: shell styles')
      ctx.effect(() => ctx.locale.register(DELETE_SESSION_NS, {
        zh: {
          menu: '永久删除会话', title: '删除会话', close: '关闭', cancel: '取消', confirm: '删除会话',
          description: '确定删除“{name}”？工作区文件会保留。此操作无法撤销。',
          pending: '正在删除会话…', failed: '删除失败，请重试。'
        },
        en: {
          menu: 'Delete session permanently', title: 'Delete session', close: 'Close', cancel: 'Cancel', confirm: 'Delete session',
          description: 'Delete “{name}”? Workspace files are kept. This can’t be undone.',
          pending: 'Deleting session…', failed: 'Deletion failed. Please try again.'
        }
      }))
      const deletion = createSessionDeletion((sessionId) => {
        const workspace = ctx.get('uiWorkspace')
        if (!workspace) throw new Error('Workspace navigation is unavailable')
        return workspace.deleteSession(sessionId)
      })
      ctx.effect(() => () => deletion.dispose())
      const deletionText = ctx.locale.bind(DELETE_SESSION_NS)
      ctx.slots.inject('shell.overlay', () => ctx.slots.register({
        name: 'shell.overlay', id: 'desktop-delete-session-dialog', locale: DELETE_SESSION_NS,
        inject: () => ({ deletion, t: deletionText })
      }, DeleteSessionDialog))
      const services = {
        sessions: ctx.sessions, workspace: ctx.uiWorkspace, deletion,
        // These optional services belong to the Work view. Other slot occupants
        // (including the enterprise deletion dialog) can activate independently.
        get workspaces() { return ctx.get?.('workspaces')?.list },
        getInput: scope => ctx.get?.('conversation')?.input.for(scope)
      }
      const navigation = installDesktopModes(ctx, services)
      const workDeliverableSurface = createWorkDeliverableSurface(navigation, ctx.sessions)
      ctx.effect(() => () => workDeliverableSurface.dispose(), 'desktop work deliverable surface lease')
      installWorkDeliverableUI(ctx, workDeliverableSurface)
      installWorkCompletionNotifications(ctx, navigation)
      if (typeof ctx.inject === 'function') ctx.inject(['desktopWorkbenches'], scoped => {
        scoped.effect(() => navigation.bindWorkbench(scoped.desktopWorkbenches))
      })
      if (typeof ctx.inject === 'function') ctx.inject(['uiConversation'], installWorkToolMessages)
      if (typeof ctx.inject === 'function') ctx.inject(['commandUi', 'inputTriggers', 'conversation', 'remote.skills'], installWorkResources)
      // `remote` and `remote.session` are separate inject names. Reading
      // `ctx.remote` without declaring `remote` throws and unmounts this slot.
      const remote = ctx.remote
      const locale = ctx.locale
      ctx.effect(() => {
        const id = 'dsh-desktop-preset-toolbar-style'
        let style = document.getElementById(id)
        if (!style || style.tagName !== 'STYLE') {
          style = document.createElement('style')
          style.dataset.plugin = 'dsh-desktop-client-ui'
          style.id = id
        }
        style.textContent = `${templateControlsCss}
          [data-dsh-sidebar-brand-identity] { display:none !important; }
          body[data-dsh-desktop-ui="dsh"] {
            --dsh-module-gutter: 18px;
            --dsh-module-top: 12px;
            --dsh-module-title: 0.875rem;
          }
          body[data-dsh-desktop-ui="dsh"] .dshWorkContent :is([data-plugin-panel], [data-testid="task-manager-page"] .t-XoWW_pageContent) {
            max-inline-size: none;
            padding-inline: var(--dsh-module-gutter);
          }
          body[data-dsh-desktop-ui="dsh"] [data-plugin-panel] > * { max-inline-size: none; }
          body[data-dsh-desktop-ui="dsh"] .dshWorkContent :is([data-plugin-panel] > header[data-window-drag], [data-testid="task-manager-page"] .t-XoWW_pageHeading, .dshWbMarketHeader) {
            padding-block-start: var(--dsh-module-top);
          }
          body[data-dsh-desktop-ui="dsh"] .dshWorkContent :is([data-plugin-panel] > header[data-window-drag], [data-testid="task-manager-page"] .t-XoWW_pageHeading, .dshWbMarketHeader, .dig-head) h1,
          body[data-dsh-desktop-ui="dsh"] .dshWorkContent .workspace-template > header strong {
            font-size: var(--dsh-module-title);
            line-height: 1.428571;
            font-weight: 600;
          }
          body[data-dsh-desktop-ui="dsh"] .dshWorkContent :is([data-plugin-panel] > header[data-window-drag], .dshWbMarketHeader) h1 {
            margin-block-start: 6px;
          }
          body[data-dsh-desktop-ui="dsh"] .dshWorkContent :is(.dshWbMarketHeader, .workspace-template > header, .dig-head) {
            padding-inline: var(--dsh-module-gutter);
          }
          body[data-dsh-desktop-ui="dsh"] .dshWorkContent [data-testid="task-manager-page"] .t-XoWW_pageHeading {
            box-sizing: border-box;
            min-block-size: 44px;
          }
          /* Windows keeps the page title directly under the caption bar. */
          body[data-dsh-desktop-ui="dsh"] .dshWorkContent .t-XoWW_pageHeading {
            padding-block-start: 0 !important;
          }
          html[data-platform="darwin"] body[data-dsh-desktop-ui="dsh"]:not([data-dsh-workspace-scene])
          .pI_x6G_frame[data-sidebar-collapsed]:has(> [data-shell-leading]) .dshWorkContent :is(
            [data-plugin-panel] > header[data-window-drag], [data-testid="task-manager-page"] .t-XoWW_pageHeading, .dshWbMarketHeader, .workspace-template > header, .dig-head
          ) {
            padding-inline-start: max(var(--dsh-module-gutter), var(--dsh-frame-leading-clearance, 160px));
          }
          [data-dsh-preset-heading] { display:flex; align-items:center; flex-wrap:wrap; gap:12px 16px; }
          [data-dsh-preset-heading] h2 { margin:0; }
          [data-dsh-preset-actions] { display:flex; flex-wrap:wrap; align-items:center; gap:8px; margin-left:auto; }
          [data-dsh-preset-actions] button { white-space:nowrap; }
          [data-dsh-preset-search] { margin-bottom:16px; }
          [data-dsh-preset-search] input[type=search]:not(.dshSettingsControl *) {
            box-sizing:border-box; width:100%; min-width:0; height:36px;
            border:1px solid var(--dsw-alias-border-l2); border-radius:10px;
            background:var(--dsw-alias-bg-module-platform); color:var(--dsw-alias-label-primary);
            padding:0 12px; font:inherit; font-size:13px;
          }
          [data-dsh-preset-search] input[type=search]:not(.dshSettingsControl *)::placeholder { color:var(--dsw-alias-label-caption); }
          [data-dsh-preset-search] input[type=search]:not(.dshSettingsControl *):focus-visible {
            outline:2px solid var(--dsw-alias-state-business-primary); outline-offset:2px;
            background:var(--dsw-alias-bg-base);
          }
        `
        document.head.appendChild(style)
        return () => style.remove()
      })
      ctx.slots.inject('sidebar.brand.mark', () =>
        ctx.slots.inject('sidebar.brand.name', () =>
          ctx.slots.inject('conversation.hero.brand.mark', function* () {
            yield ctx.slots.register({ name: 'sidebar.brand.mark', inject: () => ({ themeStore }) }, DesktopBrandMark)
            yield ctx.slots.register({ name: 'sidebar.brand.name' }, DesktopBrandName)
            yield ctx.slots.register(
              { name: 'conversation.hero.brand.mark', inject: () => ({ navigation, themeStore }) },
              ConversationBrandMark
            )
          })
        )
      )
      ctx.slots.inject('conversation.chat.assistant-actions', () => ctx.slots.register({
        name: 'conversation.chat.assistant-actions', id: 'desktop-read-response',
        inject: sessionId => ({ sessionId, navigation, services, t: ctx.locale.bind(MODES_NS) })
      }, WorkSpeechAction))
      ctx.slots.inject('conversation.hero.brand.title', () => ctx.slots.register({ name: 'conversation.hero.brand.title', inject: () => ({ navigation, services, t: ctx.locale.bind(MODES_NS) }) }, ConversationBrandTitle))
      ctx.slots.inject('sidebar.workspaces.session.menu.item', () =>
        ctx.slots.register({
          name: 'sidebar.workspaces.session.menu.item',
          id: 'desktop-delete-session',
          order: 900,
          locale: DELETE_SESSION_NS,
          inject: () => ({ deletion, t: deletionText })
        }, DeleteSessionMenuItem)
      )
      ctx.slots.inject('sidebar.workspaces.session.menu.item', () =>
        ctx.slots.register({
          name: 'sidebar.workspaces.session.menu.item',
          id: 'desktop-open-session-folder',
          order: 800,
          inject: () => ({
            openInFinder: (sessionId) => {
              const cwd = ctx.get('sessions').list.getSnapshot().byId[sessionId]?.cwd
              if (!cwd) throw new Error('Session workspace directory is unavailable')
              return window.dshDesktop.openInFinder(cwd)
            }
          })
        }, OpenSessionFolderMenuItem)
      )
      ctx.effect(() => ctx.locale.register(UNREAD_SESSION_NS, {
        zh: { markRead: '标为已读', markUnread: '标为未读' },
        en: { markRead: 'Mark as read', markUnread: 'Mark as unread' },
        ja: { markRead: '既読にする', markUnread: '未読にする' },
        es: { markRead: 'Marcar como leído', markUnread: 'Marcar como no leído' },
        fr: { markRead: 'Marquer comme lu', markUnread: 'Marquer comme non lu' },
        de: { markRead: 'Als gelesen markieren', markUnread: 'Als ungelesen markieren' },
        ru: { markRead: 'Отметить как прочитанное', markUnread: 'Отметить как непрочитанное' },
        pt: { markRead: 'Marcar como lida', markUnread: 'Marcar como não lida' }
      }))
      ctx.slots.inject('sidebar.workspaces.session.menu.item', () =>
        ctx.slots.register({
          name: 'sidebar.workspaces.session.menu.item',
          id: 'desktop-unread-session',
          order: 350,
          locale: UNREAD_SESSION_NS
        }, UnreadSessionMenuItem)
      )
    }

    exports.createWorkKnowledgeComposer = createWorkKnowledgeComposer
    exports.skillReferenceSource = skillReferenceSource
    exports.toolReferenceSource = toolReferenceSource
    exports.selectWorkDeliverableSurfaceSession = selectWorkDeliverableSurfaceSession
    exports.createWorkDeliverableSurface = createWorkDeliverableSurface
    exports.readWorkDeliverableToolMeta = readWorkDeliverableToolMeta
    exports.shouldPromptWorkDeliverable = shouldPromptWorkDeliverable
    exports.workDeliverableErrorCopy = workDeliverableErrorCopy
    exports.reduceWorkDeliverableSaveEvent = reduceWorkDeliverableSaveEvent
    exports.workDeliverableFileLabel = workDeliverableFileLabel
    exports.workDeliverableSpaceOptions = workDeliverableSpaceOptions
    exports.canConfirmWorkDeliverableSave = canConfirmWorkDeliverableSave
    exports.createWorkDeliverableProposalRegistry = createWorkDeliverableProposalRegistry
    exports.TemplateLibraryControls = TemplateLibraryControls
    exports.readHttpLink = readHttpLink
    exports.configuredLinkDestination = configuredLinkDestination
    exports.linkClickFollowsSetting = linkClickFollowsSetting
    exports.conversationSessionId = conversationSessionId
    exports.apply = apply
    exports.installWorkCompletionNotifications = installWorkCompletionNotifications
    exports.inject = inject
    return module.exports
  }
})
