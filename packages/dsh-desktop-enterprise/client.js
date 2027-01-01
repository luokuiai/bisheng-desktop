window.__ModuleLoader__.load({
  id: 'dsh-desktop-enterprise',
  factory: (require) => {
    const module = { exports: {} }
    const exports = module.exports
    Object.defineProperty(exports, Symbol.toStringTag, { value: 'Module' })

    const React = require('react')
    const { createElement: h, useCallback, useEffect, useRef, useState, useSyncExternalStore } = React
    let primitives = {}
    try {
      primitives = require('@deepseek-ai/dsh-client-ui-primitives/client') || {}
    } catch {
      // Harness 0.2.2 registered the primitives under the package name.
      try { primitives = require('@deepseek-ai/dsh-client-ui-primitives') || {} } catch { /* Keep the existing local UI fallbacks. */ }
    }
    const Fallback = ({ children, ...props }) => h('div', props, children)
    const FallbackButton = ({ children, ...props }) => h('button', props, children)
    const FallbackIcon = (props) => h('span', { 'aria-hidden': 'true', ...props })

    const Button = primitives.Button || FallbackButton
    const PrimitiveButton = Button
    const SegmentedControl = primitives.SegmentedControl || Fallback
    const Tooltip = primitives.Tooltip || (({ children }) => children)
    const Menu = primitives.Menu || Fallback
    const MenuItemButton = primitives.MenuItemButton || FallbackButton
    const Modal = primitives.Modal || Fallback

    const IconSettingsOutlineRegular = primitives.IconSettingsOutlineRegular || FallbackIcon
    const IconChecklistOutlineRegular = primitives.IconChecklistOutlineRegular || FallbackIcon
    const IconChecklistOutlineMedium = primitives.IconChecklistOutlineMedium || FallbackIcon
    const IconPaperPlaneOutlineMedium = primitives.IconPaperPlaneOutlineMedium || FallbackIcon
    const IconAlarmClockOutlineMedium = primitives.IconAlarmClockOutlineMedium || FallbackIcon
    const IconGaugeOutlineMedium = primitives.IconGaugeOutlineMedium || FallbackIcon
    const IconApiOutlineMedium = primitives.IconApiOutlineMedium || FallbackIcon
    const IconInfoOutlineMedium = primitives.IconInfoOutlineMedium || FallbackIcon
    const IconUserOutlineMedium = primitives.IconUserOutlineMedium || FallbackIcon
    const IconChevronDownOutlineRegular = primitives.IconChevronDownOutlineRegular || FallbackIcon
    const IconCloseOutlineRegular = primitives.IconCloseOutlineRegular || FallbackIcon
    const LAST_BASE_KEY = 'dshDesktopEnterprise.lastBase'
    const MANUAL_FALLBACK_DELAY_MS = 8_000
    const ENTERPRISE_SECTION_ID = 'enterprise-account'
    const OPEN_SETTINGS_SECTION_EVENT = 'dsh-desktop:open-settings-section'
    const BISHENG_PROVIDER_ROUTE = 'bisheng-enterprise'
    const productName = 'TanTan-AI'
    const NS = 'settings.desktopEnterprise'
    const SAFETY_NS = 'enterprise.contentSafety'
    const safetyCopy = {
      zh: {
        CONTENT_FILTERED: '内容包含敏感词，本次请求已停止。',
        CONTENT_CHECK_UNAVAILABLE: '暂时无法检查内容，请稍后重试。'
      },
      en: {
        CONTENT_FILTERED: 'This request was stopped because sensitive words were detected.',
        CONTENT_CHECK_UNAVAILABLE: 'Content checking is temporarily unavailable. Try again later.'
      },
      ja: {
        CONTENT_FILTERED: '制限された語句が検出されたため、このリクエストを停止しました。',
        CONTENT_CHECK_UNAVAILABLE: '現在、コンテンツを確認できません。しばらくしてから再試行してください。'
      }
    }

    function bindContentSafetyLocale(locale) {
      // Cookies are not port scoped; include the full authority in this display-only bridge.
      const name = 'dshEnterpriseSafetyLocale_' + encodeURIComponent(window.location.host.toLowerCase())
      const t = locale.bind(SAFETY_NS)
      const attributes = '; Path=/; SameSite=Strict' + (window.location.protocol === 'https:' ? '; Secure' : '')
      const owner = window.crypto.randomUUID()
      let owned
      let publishedCopy
      const publish = () => {
        const messages = {
          CONTENT_FILTERED: t('CONTENT_FILTERED'),
          CONTENT_CHECK_UNAVAILABLE: t('CONTENT_CHECK_UNAVAILABLE')
        }
        const copy = JSON.stringify(messages)
        if (copy === publishedCopy) return
        const value = encodeURIComponent(JSON.stringify({ owner, messages }))
        document.cookie = name + '=' + value + attributes
        owned = value
        publishedCopy = copy
      }
      publish()
      const unsubscribe = locale.subscribe(publish)
      return () => {
        unsubscribe()
        const current = document.cookie.split(';').map(part => part.trim()).find(part => part.startsWith(name + '='))
        if (current === name + '=' + owned) document.cookie = name + '=; Max-Age=0' + attributes
      }
    }

    const zh = {
      ratioBase: '基准',
      ratioFree: '免费',
      ratioHint: '积分倍率：按输入与输出 3:1 估算，相对企业设置的基准模型；实际按每次用量扣积分。',
      seat_not_assigned: '当前服务版本不支持直接登录，请联系管理员升级平台。',
      seat_revoked: '当前登录已失效，请重新登录。',
      seat_limit_reached: '当前平台仍启用了旧版接入限制，请联系管理员升级。',

      nav: '账号与用量',
      title: '账号与用量',
      managedModels: '企业提供的模型',
      platform: '企业平台地址',
      signInTitle: '登录企业账号',
      signInIntro: '登录后可使用聊天，以及企业为你授权的模型、工具和技能。',
      platformHelp: '填写你平时访问企业平台的地址，也可以向管理员获取。',
      configuredPlatformHelp: '此地址由安装包配置。',
      browserHelp: '下一步将在浏览器中打开企业平台登录页。',
      authorizationHelp: '请在浏览器中完成登录并授权，再回到客户端继续。',
      manualHelp: '已经在浏览器中完成授权？也可以粘贴页面提供的一次性登录码。',
      login: '在浏览器中登录',
      loginAgain: '重新登录',
      loggingIn: '等待浏览器授权…',
      learnMore: '了解企业版',
      openWorkspace: '进入企业工作台',
      unlimitedUsage: '不限额度',
      usageLabel: '剩余积分',
      usageUnavailable: '积分暂不可用',
      creditsHelp: '企业分配的积分扣除已用积分后的余额。',
      cachedModels: '模型列表更新失败，正在使用上次授权的模型。',
      modelsOffline: '暂时无法获取模型列表，请检查网络连接后重试。',
      retryModels: '重试',
      retryModelsFailed: '模型列表刷新失败，请稍后再试。',
      usedCredits: '已消耗积分',
      totalCredits: '总分配额度',
      vision: '视觉',
      visionHint: '企业已开启图片输入',
      ticket: '一次性登录码',
      submitTicket: '完成登录',
      refresh: '刷新',
      logout: '退出登录',
      models: '可用模型',
      modelAvailable: '可用',
      noModels: '暂无可用模型，请联系管理员授权。',
      secureUnavailable: '系统安全存储不可用，企业登录已停用。',
      secureRetry: '系统安全存储暂时不可用，请解锁后重试。',
      confirmTitle: '确认企业平台',
      confirmLead: '确认后将切换到以下企业平台，并在浏览器中登录。',
      insecureTitle: '确保服务地址可信',
      insecureLead: '登录信息会明文传输，确保以下服务地址由可信来源提供。',
      confirm: '确认并登录',
      insecureConfirm: '确认为可信来源',
      cancel: '取消',
      invalid_grant: '本次登录授权已失效，请重新发起登录。',
      pkce_verification_failed: '登录验证失败，请重新发起登录。',
      authorization_expired: '登录授权已过期，请重新登录。',
      authorization_conflict: '本次登录状态发生冲突，请重新发起登录。',
      invalid_access_token: '登录凭证已失效，请重新登录。',
      invalid_refresh_token: '登录已失效，请重新登录。',
      refresh_token_reused: '登录状态已失效，请重新登录。',
      session_expired: '登录会话已过期，请重新登录。',
      session_revoked: '本次登录会话已失效，请重新登录。',
      license_invalid: '平台客户端授权无效，请联系管理员。',
      license_expired: '平台客户端授权已过期，请联系管理员。',
      dsh_disabled: '管理员已关闭客户端功能，请联系管理员。',
      user_disabled: '当前账号不可用，请联系管理员。',
      tenant_unavailable: '账号所属组织暂不可用，请联系管理员。',
      authorization_unavailable: '平台授权服务暂不可用，请稍后重试。',
      too_many_requests: '操作过于频繁，请稍后重试。',
      internal_error: '平台服务异常，请稍后重试或联系管理员。',
      access_denied: '你已取消本次登录授权。',
      authorization_failed: '本次登录授权失败，请重新发起登录。',
      network_error: '无法连接企业平台，请检查地址和网络。',
      invalid_response: '平台响应异常，请检查服务地址或联系管理员。',
      invalid_platform_url: '服务地址格式不正确，请输入完整地址，例如 https://platform.example.com。',
      contract_incompatible: '客户端与平台版本不兼容，请联系管理员更新。',
      model_not_allowed: '当前模型未获授权或已不可用，请刷新模型列表或联系管理员。',
      vault_decrypt_failed: '企业登录凭证无法解密。'
    }

    const en = {
      ratioBase: 'Base',
      ratioFree: 'Free',
      ratioHint: 'Credit ratio, estimated at 3:1 input to output against the base model set by your organization. Each call is charged by its actual usage.',
      seat_not_assigned: 'This server uses a legacy sign-in policy. Ask your administrator to upgrade the platform.',
      seat_revoked: 'Your sign-in is no longer valid. Sign in again.',
      seat_limit_reached: 'This server still enforces a legacy access limit. Ask your administrator to upgrade.',

      nav: 'Account and usage',
      title: 'Account and usage',
      managedModels: 'Models provided by your enterprise',
      platform: 'Enterprise platform URL',
      signInTitle: 'Sign in to your enterprise account',
      signInIntro: 'Sign in to use Chat and the models, tools, and skills authorized by your organization.',
      platformHelp: 'Enter the URL you normally use for your enterprise platform, or ask your administrator for it.',
      configuredPlatformHelp: 'This address is configured by the installer.',
      browserHelp: 'The next step opens the enterprise platform sign-in page in your browser.',
      authorizationHelp: 'Complete sign-in and authorization in your browser, then return to the app to continue.',
      manualHelp: 'Already authorized in your browser? You can also paste the one-time code provided on that page.',
      login: 'Sign in in browser',
      loginAgain: 'Sign in again',
      loggingIn: 'Waiting for browser authorization…',
      learnMore: 'Learn about Enterprise',
      openWorkspace: 'Open Enterprise Workspace',
      unlimitedUsage: 'Unlimited',
      usageLabel: 'Credits remaining',
      usageUnavailable: 'Credits unavailable',
      creditsHelp: 'Your credit allocation minus credits used.',
      cachedModels: 'Could not update the list. Using the last authorized models.',
      modelsOffline: 'Could not load the model list. Check your connection and try again.',
      retryModels: 'Retry',
      retryModelsFailed: 'Model refresh failed. Try again later.',
      usedCredits: 'Used Credits',
      totalCredits: 'Total Allocation',
      vision: 'Vision',
      visionHint: 'Image input enabled by your enterprise',
      ticket: 'One-time code',
      submitTicket: 'Complete sign-in',
      refresh: 'Refresh',
      logout: 'Sign out',
      models: 'Available models',
      modelAvailable: 'Available',
      noModels: 'No models are available. Ask your administrator to authorize one.',
      secureUnavailable: 'Operating-system secure storage is unavailable. Enterprise sign-in is disabled.',
      secureRetry: 'Unlock your system’s secure storage and try again.',
      confirmTitle: 'Confirm enterprise platform',
      confirmLead: 'Continue to switch to this enterprise platform and sign in through your browser.',
      insecureTitle: 'Make sure the service URL is trusted',
      insecureLead: 'Sign-in details will be sent in cleartext. Make sure the following service URL comes from a trusted source.',
      confirm: 'Confirm and sign in',
      insecureConfirm: 'Confirm as a trusted source',
      cancel: 'Cancel',
      invalid_grant: 'This sign-in authorization is no longer valid. Start sign-in again.',
      pkce_verification_failed: 'Sign-in verification failed. Start sign-in again.',
      authorization_expired: 'This sign-in authorization has expired. Sign in again.',
      authorization_conflict: 'This sign-in conflicted with another attempt. Start sign-in again.',
      invalid_access_token: 'Your sign-in credential is no longer valid. Sign in again.',
      invalid_refresh_token: 'Your sign-in is no longer valid. Sign in again.',
      refresh_token_reused: 'Your sign-in state is no longer valid. Sign in again.',
      session_expired: 'Your sign-in session has expired. Sign in again.',
      session_revoked: 'This sign-in session is no longer valid. Sign in again.',
      license_invalid: 'The platform client license is invalid. Contact your administrator.',
      license_expired: 'The platform client license has expired. Contact your administrator.',
      dsh_disabled: 'An administrator has turned off the client. Contact your administrator.',
      user_disabled: 'This account is unavailable. Contact your administrator.',
      tenant_unavailable: 'Your organization is temporarily unavailable. Contact your administrator.',
      authorization_unavailable: 'The authorization service is temporarily unavailable. Try again later.',
      too_many_requests: 'Too many attempts. Try again later.',
      internal_error: 'The platform service failed. Try again later or contact an administrator.',
      access_denied: 'You cancelled this sign-in.',
      authorization_failed: 'This sign-in authorization failed. Start sign-in again.',
      network_error: 'Could not reach the enterprise platform. Check the service address and your network.',
      invalid_response: 'The platform returned an unexpected response. Check the service address or contact your administrator.',
      invalid_platform_url: 'Enter a complete service URL, such as https://platform.example.com.',
      contract_incompatible: 'This client is incompatible with the platform. Ask your administrator to update it.',
      model_not_allowed: 'This model is not authorized or is unavailable. Refresh the model list or contact your administrator.',
      vault_decrypt_failed: 'Enterprise credential vault could not be decrypted.'
    }

    function installStyles() {
      let style = document.getElementById('dsh-desktop-enterprise-style')
      if (!style) {
        style = document.createElement('style')
        style.id = 'dsh-desktop-enterprise-style'
        document.head.appendChild(style)
      }
      style.textContent = `
        .dshEnterprise {
          max-width: 720px;
          color: var(--dsw-alias-label-primary);
        }
        .dshEnterpriseTitleRow {
          display: flex;
          align-items: center;
          justify-content: space-between;
          flex-wrap: wrap;
          gap: 12px;
          margin: 0 0 12px;
        }
        .dshEnterpriseTitleRow h2 {
          margin: 0;
          flex: 0 0 auto;
          width: auto;
          color: var(--dsw-alias-label-primary);
          font-size: 18px;
          font-weight: 600;
          line-height: normal;
        }
        .dshEnterpriseLoginIntro { margin: 0 0 24px; font-size: 14px; line-height: 1.6; color: var(--dsw-alias-label-secondary); }
        .dshEnterpriseLoginHelp { margin: 8px 0 0; font-size: 13px; line-height: 1.6; color: var(--dsw-alias-label-secondary); }
        .dshEnterprisePendingCopy { flex: 1; }
        .dshEnterpriseManagedModels { margin: 16px 0; }
        .dshEnterprise h3 {
          margin: 0 0 8px;
          font-size: 14px;
          font-weight: 500;
          line-height: 22px;
        }
        .dshEnterpriseHint {
          color: var(--ds-text-secondary, #6d7178);
          line-height: 1.55;
        }
        .dshEnterpriseLabel {
          display: grid;
          gap: 7px;
          font-size: 13px;
          font-weight: 650;
        }
        .dshEnterpriseInput {
          box-sizing: border-box;
          width: 100%;
          height: 38px;
          padding: 0 11px;
          border: 1px solid var(--ds-border, #ccd0d5);
          border-radius: 9px;
          color: inherit;
          background: transparent;
          font: inherit;
        }
        .dshEnterpriseActions {
          display: flex;
          flex-wrap: wrap;
          gap: 8px;
          margin-top: 14px;
        }
        .dshEnterpriseButton {
          min-height: 36px;
          padding: 7px 13px;
          border: 1px solid var(--ds-border, #ccd0d5);
          border-radius: 9px;
          color: inherit;
          background: var(--ds-bg-primary, #fff);
          cursor: pointer;
          font: inherit;
          font-weight: 650;
        }
        .dshEnterpriseButton.primary {
          border-color: #2468f2;
          color: #fff;
          background: #2468f2;
        }
        .dshEnterpriseButton.danger {
          color: #b42318;
        }
        .dshEnterpriseButton:disabled,
        .dshEnterpriseIconButton:disabled {
          opacity: .5;
          cursor: default;
        }
        .dshEnterpriseWorkspaceBtn {
          display: inline-flex;
          align-items: center;
          gap: 4px;
          height: 24px;
          padding: 0 6px;
          border: 0;
          border-radius: var(--dsw-radius-sm, 6px);
          color: var(--dsw-alias-label-secondary);
          background: transparent;
          font-size: 12px;
          font-weight: 400;
          line-height: 24px;
          text-decoration: none;
          cursor: pointer;
          white-space: nowrap;
          transition: background .15s ease, color .15s ease;
        }
        .dshEnterpriseWorkspaceBtn:hover {
          color: var(--dsw-alias-label-primary);
          background: var(--dsw-alias-interactive-bg-hover);
        }
        .dshEnterpriseWorkspaceBtn:active {
          background: var(--dsw-alias-interactive-bg-active, rgba(0, 0, 0, .08));
        }
        .dshEnterpriseWorkspaceBtn:focus-visible {
          outline: 2px solid var(--dsw-alias-label-primary);
          outline-offset: 2px;
        }
        .dshEnterpriseWorkspaceIcon {
          display: inline-flex;
          align-items: center;
          font-size: 11px;
          opacity: .75;
        }
        .dshEnterpriseLearnMoreShell {
          display: inline-flex;
        }
        .dshEnterpriseLearnMore {
          display: inline-flex;
          align-items: center;
          gap: 4px;
          height: 24px;
          padding: 0 6px;
          border: 0;
          border-radius: var(--dsw-radius-sm, 6px);
          color: var(--dsw-alias-label-secondary);
          background: transparent;
          font: inherit;
          font-size: 12px;
          font-weight: 400;
          line-height: 24px;
          cursor: pointer;
          white-space: nowrap;
          transition: background .15s ease, color .15s ease;
        }
        .dshEnterpriseLearnMore:hover {
          color: var(--dsw-alias-label-primary);
          background: var(--dsw-alias-interactive-bg-hover);
        }
        .dshEnterpriseLearnMore:focus-visible,
        .dshEnterpriseLogout:focus-visible,
        .dshEnterpriseIconButton:focus-visible {
          outline: 2px solid var(--dsw-alias-label-primary);
          outline-offset: 2px;
        }
        /* Keep sign-out as the final, explicitly destructive account action. */
        .dshEnterprise .dshEnterpriseLogout {
          margin: 16px 0 8px;
          color: var(--dsw-alias-state-error-primary);
        }
        .dshEnterpriseBoardLogout {
          margin: 16px 0 8px;
        }
        .dshEnterprise .dshEnterpriseLogout:hover:not(:disabled),
        .dshEnterprise .dshEnterpriseLogout:focus-visible:not(:disabled) {
          background: var(--dsw-alias-interactive-bg-hover-danger);
        }
        .dshEnterpriseSectionHeader {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 12px;
          margin-top: 18px;
        }
        .dshEnterpriseSectionHeader h3 {
          margin: 0;
        }
        .dshEnterpriseIconButton {
          display: inline-flex;
          width: 32px;
          height: 32px;
          align-items: center;
          justify-content: center;
          padding: 0;
          border: 0;
          border-radius: 6px;
          color: var(--dsw-alias-label-secondary);
          background: transparent;
          cursor: pointer;
          font: 18px/1 system-ui;
        }
        .dshEnterpriseIconButton:hover {
          color: var(--dsw-alias-label-primary);
          background: var(--dsw-alias-interactive-bg-hover);
        }
        .dshEnterprisePending {
          display: flex;
          align-items: center;
          gap: 8px;
          margin-top: 14px;
        }
        .dshEnterprisePendingSpinner {
          display: inline-block;
          font: 18px/1 system-ui;
          animation: dshEnterprisePendingSpin .8s linear infinite;
        }
        @media (prefers-reduced-motion: reduce) {
          .dshEnterprisePendingSpinner {
            animation: none;
          }
        }
        @keyframes dshEnterprisePendingSpin {
          to { transform: rotate(360deg); }
        }
        .dshEnterpriseModels {
          display: grid;
          margin: 12px 0 0;
          padding: 0;
          list-style: none;
        }
        .dshEnterpriseModels li {
          box-sizing: border-box;
          min-width: 0;
          border: 0;
          border-top: 1px solid var(--dsw-alias-border-l2);
          background: transparent;
          padding: 12px 2px;
          font-size: 14px;
          line-height: 22px;
        }
        .dshEnterpriseModels li:first-child {
          border-top: 0;
        }
        .dshEnterpriseModelIdentity {
          display: grid;
          gap: 2px;
          min-width: 0;
        }
        .dshEnterpriseModelTitle {
          display: flex;
          flex-wrap: wrap;
          align-items: center;
          gap: 8px;
        }
        .dshEnterpriseModelStatus {
          display: inline-block;
          flex: 0 0 8px;
          width: 8px;
          height: 8px;
          border-radius: 50%;
          background: var(--dsw-alias-state-success-primary);
        }
        .dshEnterpriseModelDetails {
          display: flex;
          flex-wrap: wrap;
          align-items: center;
          gap: 10px;
        }
        .dshEnterpriseModelProvider {
          color: var(--dsw-alias-label-secondary);
          font-size: 12px;
          line-height: 18px;
        }
        .dshEnterpriseModelName {
          min-width: 0;
          overflow-wrap: anywhere;
          font-weight: 500;
        }
        .dshEnterpriseModelVision {
          display: inline-flex;
          align-items: center;
          gap: 4px;
          flex: none;
          color: var(--dsw-alias-label-secondary);
          font-size: 12px;
          line-height: 18px;
          white-space: nowrap;
        }
        .dshEnterpriseModelRatio { color:var(--dsw-alias-label-secondary);font-size:12px;line-height:18px;font-variant-numeric:tabular-nums;white-space:nowrap }
        .dshEnterpriseModelVision svg {
          flex: none;
        }
        .dshEnterpriseModels.paused {
          opacity: .5;
        }
        .dshEnterpriseManual {
          margin-top: 18px;
        }
        .dshEnterpriseError {
          margin-top: 12px;
          padding: 10px 12px;
          border-radius: 9px;
          color: #b42318;
          background: #fef3f2;
          font-size: 13px;
          line-height: 1.45;
        }
        .dshEnterpriseConfirm {
          margin-top: 18px;
          padding: 18px;
          border: 1px solid #8fb2ff;
          border-radius: 14px;
          background: #edf4ff;
        }
        .dshEnterpriseConfirm strong {
          display: block;
          margin: 12px 0 4px;
          overflow-wrap: anywhere;
        }
        body[data-ds-dark-theme] .dshEnterpriseInput,
        body[data-ds-dark-theme] .dshEnterpriseButton {
          color: #f2f3f5;
          background: #1f2024;
          border-color: #50535c;
        }
        body[data-ds-dark-theme] .dshEnterpriseWorkspaceBtn {
          color: var(--dsw-alias-label-secondary);
          background: transparent;
        }
        body[data-ds-dark-theme] .dshEnterpriseWorkspaceBtn:hover {
          color: var(--dsw-alias-label-primary);
          background: var(--dsw-alias-interactive-bg-hover);
        }
        body[data-ds-dark-theme] .dshEnterpriseError {
          color: #ffb4ab;
          background: #421b1b;
        }
        body[data-ds-dark-theme] .dshEnterpriseConfirm {
          background: #17294a;
          border-color: #4779d8;
        }
      `
    }

    const ACCOUNT_CHANGED_EVENT = 'dsh-desktop:enterprise-account-changed'

    const marketZh = {
      tab: '企业市场', summary: '浏览和管理企业提供的插件。', intro: '安装企业提供的插件，供当前企业账号使用。', refresh: '刷新',
      loading: '正在读取企业插件…', empty: '企业暂未提供插件，请联系管理员导入。',
      failed: '暂时无法读取企业插件，请重试或联系管理员。',
      protocolMismatch: '当前客户端需要更新后的企业市场，请联系管理员升级服务端。',
      authorizationUnavailable: '企业插件需要桌面授权服务，请在桌面客户端中打开市场或联系管理员。',
      endpointUnavailable: '企业市场接口不可用，请检查企业插件是否已加载或联系管理员。',
      install: '安装', update: '更新',
      installed: '已安装', uninstall: '卸载', enable: '启用', disable: '停用', disabled: '已停用',
      version: '版本', incompatible: '当前系统或版本暂不支持',
      installing: '安装中…', updating: '更新中…', enabling: '启用中…', disabling: '停用中…', uninstalling: '卸载中…', unsupported: '暂不支持', setup: '企业市场暂未就绪，可联系管理员完成配置。',
      cancel: '取消', confirmDisableTitle: '停用「{name}」？', confirmDisableBody: '停用后该插件提供的功能将暂时不可用，你可以随时重新启用。', confirmDisable: '确认停用',
      confirmUninstallTitle: '卸载「{name}」？', confirmUninstallBody: '卸载后该插件将从当前工作台移除，之后可以重新安装。', confirmUninstall: '确认卸载'
    }
    const marketEn = {
      tab: 'Enterprise Market', summary: 'Browse and manage plugins provided by your enterprise.', intro: 'Install plugins provided for your current enterprise account.', refresh: 'Refresh',
      loading: 'Loading enterprise plugins…', empty: 'Your enterprise has no plugins yet. Contact your administrator.',
      failed: 'Enterprise plugins are unavailable. Try again or contact your administrator.',
      protocolMismatch: 'This Desktop requires a newer enterprise market. Ask an administrator to upgrade the server.',
      authorizationUnavailable: 'Enterprise plugins require the desktop authorization service. Open the market in the desktop app or contact your administrator.',
      endpointUnavailable: 'The enterprise market endpoint is unavailable. Check that the enterprise plugin is loaded or contact your administrator.',
      install: 'Install', update: 'Update',
      installed: 'Installed', uninstall: 'Uninstall', enable: 'Enable', disable: 'Disable', disabled: 'Disabled',
      version: 'Version', incompatible: 'Unsupported system or Desktop version',
      installing: 'Installing…', updating: 'Updating…', enabling: 'Enabling…', disabling: 'Disabling…', uninstalling: 'Uninstalling…', unsupported: 'Unavailable', setup: 'The enterprise market is not ready. Contact your administrator.',
      cancel: 'Cancel', confirmDisableTitle: 'Disable “{name}”?', confirmDisableBody: 'Its features will be temporarily unavailable until you enable it again.', confirmDisable: 'Disable',
      confirmUninstallTitle: 'Uninstall “{name}”?', confirmUninstallBody: 'This removes the plugin from this workspace. You can install it again later.', confirmUninstall: 'Uninstall'
    }

    let marketTranslate
    let accountTranslate
    let settingsTranslate = (key) => key
    function marketLabels() { return Object.fromEntries(Object.keys(marketEn).map(key => [key, marketTranslate(key)])) }
    function marketStatusCopy(cause) {
      const code = typeof cause?.errorCode === 'string' ? cause.errorCode : ''
      if (code === 'protocol_mismatch') return marketLabels().protocolMismatch
      if (code === 'authorization_unavailable') return marketLabels().authorizationUnavailable
      if (code === 'market_endpoint_unavailable') return marketLabels().endpointUnavailable
      if ((code === 'seat_revoked' || code === 'session_expired') && accountTranslate) {
        const known = accountErrorCopy(code, accountTranslate)
        if (known) return known
      }
      return ''
    }

    function installMarketStyles() {
      if (document.getElementById('dsh-enterprise-market-style')) return
      const style = document.createElement('style')
      style.id = 'dsh-enterprise-market-style'
      style.textContent = `
        .dshEnterpriseMarket{color:var(--dsw-alias-label-primary);display:grid;gap:18px;min-width:0;container-type:inline-size}
        .dshEnterpriseMarketHead{display:flex;justify-content:space-between;align-items:flex-start;gap:16px}.dshEnterpriseMarketHead strong{font-size:15px;overflow-wrap:anywhere}.dshEnterpriseMarket p{margin:0;color:var(--dsw-alias-label-secondary);font-size:13px;line-height:1.6}.dshEnterpriseMarketHead p{margin-top:5px}.dshEnterpriseMarketHead button{flex-shrink:0}
        .dshEnterpriseMarketList{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px;align-items:stretch}.dshEnterpriseMarketCard{box-sizing:border-box;min-width:0;min-height:180px;border:1px solid var(--dsw-alias-border-l2);border-radius:12px;padding:16px;background:var(--dsw-alias-bg-layer-3);display:flex;flex-direction:column;gap:12px}.dshEnterpriseMarketCardHead{display:flex;justify-content:space-between;align-items:flex-start;gap:12px}.dshEnterpriseMarketCardTitle{min-width:0;flex:1}.dshEnterpriseMarketCard h3{margin:2px 0 4px;font-size:15px;line-height:1.4;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.dshEnterpriseMarketPublisher{font-size:12px;color:var(--dsw-alias-label-tertiary);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.dshEnterpriseMarketCardControls{display:flex;flex-direction:row;align-items:center;justify-content:flex-end;flex-shrink:0;gap:6px;flex-wrap:nowrap}.dshEnterpriseMarketCardControls>.primary{min-width:62px;text-align:center}.dshEnterpriseMarketDescription{display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:3;overflow:hidden;min-height:42px}.dshEnterpriseMarketCardFooter{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-top:auto}.dshEnterpriseMarketVersion{font-size:11px;color:var(--dsw-alias-label-secondary);border:1px solid var(--dsw-alias-border-l2);border-radius:4px;padding:2px 6px}.dshEnterpriseMarketInstalled{font-size:12px;color:var(--dsw-alias-label-secondary);white-space:nowrap}
        .dshEnterpriseMarketActions{display:flex;align-items:center;gap:6px}
        .dshEnterpriseMarket button:not(.dshSettingsControl *){font:inherit;font-size:12px;cursor:pointer;border:1px solid var(--dsw-alias-border-l2);border-radius:9px;padding:7px 12px;background:transparent;color:inherit}
        .dshEnterpriseMarket button.primary:not(.dshSettingsControl *){background:var(--dsw-alias-button-primary-fill);color:var(--dsw-alias-label-primary-foreground);border-color:transparent}
        .dshEnterpriseMarket button.danger:not(.dshSettingsControl *){background:var(--dsw-alias-state-error-primary);color:#fff;border-color:transparent}
        .dshEnterpriseMarket button:not(.dshSettingsControl *):disabled{opacity:.5;cursor:default}
        .dshEnterpriseMarket button:not(.dshSettingsControl *):focus-visible{outline:2px solid var(--dsw-alias-border-l3);outline-offset:2px}
        .dshEnterpriseMarket .dshEnterpriseMarketError{color:var(--dsw-alias-state-error-primary);font-size:12px;overflow-wrap:anywhere}
        .dshEnterpriseMarketCardControls button:not(.dshSettingsControl *){padding:4px 8px;white-space:nowrap}
        .dshEnterpriseMarketConfirmText{margin:0;color:var(--dsw-alias-label-secondary);font-size:13px;line-height:1.6}
        .dshEnterpriseMarketConfirmActions{display:flex;justify-content:flex-end;gap:8px}
        .dshEnterpriseMarketConfirmActions button:not(.dshSettingsControl *){font:inherit;font-size:12px;cursor:pointer;border:1px solid var(--dsw-alias-border-l2);border-radius:9px;padding:7px 12px;background:transparent;color:var(--dsw-alias-label-primary)}
        .dshEnterpriseMarketConfirmActions button:not(.dshSettingsControl *):hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover)}
        .dshEnterpriseMarketConfirmActions button:not(.dshSettingsControl *):disabled{opacity:.5;cursor:default}
        .dshEnterpriseMarketConfirmActions button.dshEnterpriseMarketConfirmPrimary:not(.dshSettingsControl *){border-color:transparent;background:var(--dsw-alias-button-primary-fill);color:var(--dsw-alias-label-primary-foreground)}
        .dshEnterpriseMarketConfirmActions button.dshEnterpriseMarketConfirmDanger:not(.dshSettingsControl *){border-color:transparent;background:var(--dsw-alias-state-error-primary);color:#fff;background-image:none}
        .dshEnterpriseMarketConfirmBackdrop{position:fixed;inset:0;z-index:1100;display:grid;place-items:center;padding:24px;background:var(--dsw-alias-bg-mask-1)}
        .dshEnterpriseMarketConfirmFallback{box-sizing:border-box;width:min(420px,100%);border-radius:14px;padding:20px;background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);box-shadow:var(--dsw-elevation-prominent)}
        .dshEnterpriseMarketConfirmFallback h2{margin:0 0 10px;font-size:16px;line-height:24px}
        .dshEnterpriseMarketConfirmFallback .dshEnterpriseMarketConfirmActions{margin-top:20px}
        @container(max-width:480px){.dshEnterpriseMarketList{grid-template-columns:minmax(0,1fr)}}
      `
      document.head.appendChild(style)
    }

    // The market API identifies owners by base, tenant and user. Never equate
    // incomplete identities: the entry may remain visible, but data cannot be bound safely.
    function marketIdentity(account) {
      const parts = [account?.base, account?.tenant?.id, account?.user?.id]
      return account?.connected === true && parts.every(value => typeof value === 'string' && value.length > 0 && !value.includes('|'))
        ? JSON.stringify(parts) : null
    }

    function EnterpriseMarketButton({ controls, variant = 'outline', children, ...props }) {
      const HostButton = controls?.PluginButton
      if (HostButton) {
        const buttonProps = variant === 'danger' ? { danger: true }
          : variant === 'primary' ? { variant: 'primary' }
            : variant === 'ghost' ? { variant: 'ghost' }
              : { variant: 'outline' }
        return h(HostButton, { type: 'button', size: 'sm', ...buttonProps, ...props }, children)
      }
      const className = primitives.Button ? undefined : variant === 'primary' ? 'primary' : variant === 'danger' ? 'danger' : undefined
      const fallbackVariant = primitives.Button ? (variant === 'primary' || variant === 'danger' ? variant : undefined) : undefined
      return h(Button, {
        type: 'button',
        ...(fallbackVariant ? { variant: fallbackVariant } : {}),
        ...(className ? { className } : {}),
        ...props
      }, children)
    }

    function EnterpriseMarketTab({ account, query = '', embedded = false }) {
      const marketCopy = marketLabels()
      const controls = useSettingsModule('controls')
      const [catalog, setCatalog] = useState(null)
      const [loading, setLoading] = useState(true)
      const [operations, setOperations] = useState({})
      const [confirmation, setConfirmation] = useState(null)
      const pendingPlugins = React.useRef(new Set())
      const [error, setError] = useState('')
      const request = React.useRef(null)
      const mounted = React.useRef(true)
      const stateRequest = React.useRef(null)
      const identity = marketIdentity(account)
      const refresh = useCallback(async () => {
        request.current?.abort(); stateRequest.current?.abort()
        const controller = new AbortController(); request.current = controller
        setLoading(true); setError('')
        if (!identity) { setCatalog(null); setError(marketCopy.setup); setLoading(false); return }
        try {
          let page = 1, all = [], next
          do {
            if (page > 100) throw new Error('Enterprise catalog page limit exceeded.')
            next = await api(`/api/enterprise.market.catalog?page=${page}`, undefined, controller.signal)
            if (!Array.isArray(next.data) || !Number.isSafeInteger(next.total) || next.total < 0 || next.total > 10000) throw new Error('Invalid enterprise catalog pagination.')
            if (!identity || marketIdentity(next) !== identity) throw new Error(marketCopy.failed)
            all.push(...next.data); page += 1
          } while (all.length < next.total && next.data.length)
          if (mounted.current && !controller.signal.aborted) setCatalog({ ...next, data: all })
        } catch (cause) {
          if (mounted.current && !controller.signal.aborted) { setCatalog(null); setError(marketStatusCopy(cause) || marketCopy.failed) }
        } finally { if (mounted.current && !controller.signal.aborted) setLoading(false) }
      }, [identity])
      useEffect(() => {
        mounted.current = true; void refresh()
        return () => { mounted.current = false; request.current?.abort(); stateRequest.current?.abort() }
      }, [refresh])
      useEffect(() => {
        const updateRuntimeState = async () => {
          if (!identity || pendingPlugins.current.size || stateRequest.current) return
          const controller = new AbortController(); stateRequest.current = controller
          try {
            const next = await api('/api/enterprise.market.state', undefined, controller.signal)
            if (mounted.current && !controller.signal.aborted && !pendingPlugins.current.size && next.connected && Array.isArray(next.installed) &&
                identity && marketIdentity(next) === identity) {
              setCatalog(current => current && ({ ...current, installed: next.installed }))
            }
          } catch {
            // Keep the last plugin state until a later focus or explicit refresh succeeds.
          } finally { if (stateRequest.current === controller) stateRequest.current = null }
        }
        const onFocus = () => { void updateRuntimeState() }
        window.addEventListener('focus', onFocus)
        return () => {
          window.removeEventListener('focus', onFocus)
          stateRequest.current?.abort(); stateRequest.current = null
        }
      }, [identity])
      async function operate(action, plugin, version) {
        if (pendingPlugins.current.has(plugin.id)) return
        pendingPlugins.current.add(plugin.id)
        setOperations(current => ({ ...current, [plugin.id]: { action } }))
        try {
          const result = await api('/api/enterprise.market.action', { action, plugin_id: plugin.id, ...(version ? { version_id: version.id } : {}) })
          if (!identity || marketIdentity(result) !== identity) throw new Error(marketCopy.failed)
          if (mounted.current) {
            // A completed operation supersedes catalog requests started earlier.
            request.current?.abort(); stateRequest.current?.abort(); setLoading(false)
            const local = result.installed.find(item => item.plugin_id === plugin.id)
            setCatalog(current => current && ({ ...current, tenant: result.tenant, user: result.user,
              installed: [...current.installed.filter(item => item.plugin_id !== plugin.id), ...(local ? [local] : [])] }))
          }
        } catch (cause) {
          if (mounted.current) setOperations(current => ({ ...current, [plugin.id]: { error: marketStatusCopy(cause) || cause.message || marketCopy.failed } }))
        } finally {
          pendingPlugins.current.delete(plugin.id)
          if (mounted.current) setOperations(current => {
            if (current[plugin.id]?.error) return current
            const next = { ...current }; delete next[plugin.id]; return next
          })
        }
      }
      const installed = new Map((catalog?.installed || []).map(item => [item.plugin_id, item]))
      const available = new Set((catalog?.data || []).map(item => item.id))
      const allRows = [...(catalog?.data || []), ...(catalog?.installed || []).filter(item => !available.has(item.plugin_id)).map(item => ({ id: item.plugin_id, display_name: item.display_name, description: item.description, versions: [], installedOnly: true }))]
      const normalizedQuery = String(query || '').trim().toLowerCase()
      const rows = normalizedQuery ? allRows.filter(plugin => {
        const metadata = plugin.versions?.find?.(version => version.id === plugin.current_version_id)?.manifest?.plugin
        return [plugin.display_name, plugin.description, metadata?.publisher, plugin.name]
          .some(value => typeof value === 'string' && value.toLowerCase().includes(normalizedQuery))
      }) : allRows
      const showEmpty = !loading && catalog && !rows.length
      return h('section', { className: `dshEnterpriseMarket${embedded ? ' dshEnterpriseMarketEmbedded' : ''}` },
        embedded ? null : h('div', { className: 'dshEnterpriseMarketHead' },
          h('div', null, h('strong', null, catalog?.tenant?.name || account.tenant?.name || marketCopy.tab), showEmpty ? null : h('p', null, marketCopy.intro)),
          h(EnterpriseMarketButton, { controls, variant: 'outline', disabled: loading, onClick: refresh }, marketCopy.refresh)),
        loading ? h('p', { role: 'status' }, marketCopy.loading) : null,
        error ? h('div', { role: 'alert', className: 'dshEnterpriseMarketError' }, error) : null,
        catalog && !catalog.installReady && catalog.failureCode === 'authorization_unavailable'
          ? h('p', { role: 'alert', className: 'dshEnterpriseMarketError' }, marketCopy.authorizationUnavailable)
          : catalog && !catalog.installReady && !showEmpty ? h('p', null, marketCopy.setup) : null,
        showEmpty ? h('p', null, marketCopy.empty) : null,
        h('div', { className: 'dshEnterpriseMarketList' }, rows.map(plugin => {
          const current = plugin.versions.find(version => version.id === plugin.current_version_id)
          const local = installed.get(plugin.id)
          const metadata = current?.manifest?.plugin
          const supported = current?.compatible === true
          const update = local && current && local.version_id !== current.id
          const operation = operations[plugin.id]
          const activeAction = operation?.action
          const busy = Boolean(activeAction)
          return h('article', { key: plugin.id, className: 'dshEnterpriseMarketCard' },
            h('div', { className: 'dshEnterpriseMarketCardHead' },
              h('div', { className: 'dshEnterpriseMarketCardTitle' },
                h('h3', { title: plugin.display_name }, plugin.display_name),
                metadata?.publisher ? h('div', { className: 'dshEnterpriseMarketPublisher', title: metadata.publisher }, metadata.publisher) : null),
              h('div', { className: 'dshEnterpriseMarketCardControls' },
                (!local || update) && current ? h(EnterpriseMarketButton, { controls, variant: 'primary', title: supported ? undefined : marketCopy.incompatible, disabled: busy || !supported || !catalog.installReady, 'aria-busy': activeAction === 'install', onClick: () => operate('install', plugin, current) }, activeAction === 'install' ? (update ? marketCopy.updating : marketCopy.installing) : supported ? (update ? marketCopy.update : marketCopy.install) : marketCopy.unsupported) : null,
                local ? h('div', { className: 'dshEnterpriseMarketActions' },
                  h(EnterpriseMarketButton, { controls, variant: 'outline', disabled: busy || (!local.enabled && !catalog.installReady), 'aria-busy': activeAction === 'enable' || activeAction === 'disable', onClick: () => { if (local.enabled) { setConfirmation({ action: 'disable', plugin, name: plugin.display_name }); return } void operate('enable', plugin) } }, activeAction === 'enable' ? marketCopy.enabling : activeAction === 'disable' ? marketCopy.disabling : local.enabled ? marketCopy.disable : marketCopy.enable),
                  h(EnterpriseMarketButton, { controls, variant: 'danger', disabled: busy, 'aria-busy': activeAction === 'uninstall', onClick: () => setConfirmation({ action: 'uninstall', plugin, name: plugin.display_name }) }, activeAction === 'uninstall' ? marketCopy.uninstalling : marketCopy.uninstall)) : null)),
            h('p', { className: 'dshEnterpriseMarketDescription', title: plugin.description }, plugin.description),
            (operation?.error || local?.error) ? h('p', { role: 'alert', className: 'dshEnterpriseMarketError' }, operation?.error || local.error) : null,
            h('div', { className: 'dshEnterpriseMarketCardFooter' },
              h('span', { className: 'dshEnterpriseMarketVersion' }, `${marketCopy.version} ${current?.version || local?.version || '—'}`),
              local ? h('span', { className: 'dshEnterpriseMarketInstalled' }, local.enabled ? marketCopy.installed : marketCopy.disabled) : null))

        })),
        h(EnterpriseMarketConfirmDialog, {
          confirmation,
          copy: marketCopy,
          controls,
          onCancel: () => setConfirmation(null),
          onConfirm: () => {
            const pending = confirmation
            if (!pending) return
            setConfirmation(null)
            void operate(pending.action, pending.plugin)
          }
        }))
    }

    function EnterpriseMarketConfirmDialog({ confirmation, copy, controls, onCancel, onConfirm }) {
      if (!confirmation) return null
      const uninstall = confirmation.action === 'uninstall'
      const title = (uninstall ? copy.confirmUninstallTitle : copy.confirmDisableTitle).replace('{name}', confirmation.name)
      const body = h('p', { className: 'dshEnterpriseMarketConfirmText' }, uninstall ? copy.confirmUninstallBody : copy.confirmDisableBody)
      const footer = h('div', { className: 'dshEnterpriseMarketConfirmActions' },
        h(EnterpriseMarketButton, { controls, variant: 'outline', onClick: onCancel }, copy.cancel),
        h(EnterpriseMarketButton, { controls, variant: uninstall ? 'danger' : 'primary', className: uninstall ? 'dshEnterpriseMarketConfirmDanger' : 'dshEnterpriseMarketConfirmPrimary', onClick: onConfirm }, uninstall ? copy.confirmUninstall : copy.confirmDisable))
      if (primitives.Modal) {
        return h(Modal, {
          open: true, title, closeLabel: copy.cancel, tone: 'warning', className: 'dshEnterpriseMarketConfirm',
          footer, onClose: onCancel
        }, body)
      }
      return h('div', { className: 'dshEnterpriseMarketConfirmBackdrop' },
        h('div', { className: 'dshEnterpriseMarketConfirmFallback', role: 'dialog', 'aria-modal': 'true', 'aria-label': title },
          h('h2', null, title), body, footer))
    }

    function bindEnterpriseMarketTab(ctx) {
      let disposeTab, identity, currentAccount, expiryTimer, retryTimer, retries = 0, disposed = false, revision = 0
      const sync = async () => {
        const currentRevision = ++revision
        window.clearTimeout(retryTimer)
        let retryable = true, stage = 'account-state', status
        try {
          const response = await fetch('/api/enterprise.state', { credentials: 'same-origin', cache: 'no-store' })
          status = response.status
          retryable = response.status !== 401 && response.status !== 403
          if (!response.ok) throw new Error(`Enterprise state unavailable (HTTP ${response.status})`)
          const account = await response.json()
          if (disposed || currentRevision !== revision) return
          const sessionExpires = account.sessionExpiresAt ? Date.parse(account.sessionExpiresAt) : undefined
          const notExpired = sessionExpires === undefined || sessionExpires > Date.now()
          const next = account.connected === true && notExpired ? marketIdentity(account) || `incomplete:${currentRevision}` : null
          currentAccount = account
          window.clearTimeout(expiryTimer)
          if (next && sessionExpires !== undefined) expiryTimer = window.setTimeout(() => { void sync() }, Math.min(sessionExpires - Date.now() + 1, 2_147_483_647))
          if (identity === next) { retries = 0; return }
          stage = 'entry-registration'
          disposeTab?.(); disposeTab = undefined; identity = next
          if (next) disposeTab = ctx.slots.inject('plugins.tab', () => ctx.slots.register({
            name: 'plugins.tab', id: 'enterprise-market', order: -20, label: () => marketLabels().tab
          }, props => h(EnterpriseMarketTab, {
            key: next,
            account: currentAccount,
            query: props?.query,
            embedded: props?.embedded === true,
          })))
          retries = 0
        } catch {
          if (!disposed && currentRevision === revision) {
            disposeTab?.(); disposeTab = undefined; identity = null
            console.warn('[enterprise-market] Enterprise market entry unavailable', { stage, status, retry: retryable && retries < 3 })
            // Recover startup/network failures without requiring a focus event.
            // Authentication failures wait for the existing account-change signal.
            if (retryable && retries < 3) retryTimer = window.setTimeout(() => { void sync() }, 1000 * 2 ** retries++)
          }
        }
      }
      const focus = () => { if (document.visibilityState === 'visible') void sync() }
      const unsubscribe = window.dshEnterpriseChat?.subscribe?.(() => { void sync() })
      window.addEventListener(ACCOUNT_CHANGED_EVENT, sync)
      window.addEventListener('focus', focus)
      document.addEventListener('visibilitychange', focus)
      void sync()
      return () => {
        disposed = true; revision += 1; disposeTab?.(); unsubscribe?.(); window.clearTimeout(expiryTimer); window.clearTimeout(retryTimer)
        window.removeEventListener(ACCOUNT_CHANGED_EVENT, sync)
        window.removeEventListener('focus', focus)
        document.removeEventListener('visibilitychange', focus)
      }
    }

    function bindEnterpriseWorkUi(ctx) {
      return ctx.inject?.(['slots', 'locale', 'remote', 'remote.session', 'sessions', 'uiWorkspace', 'layout'], scoped => {
        let disposed = false
        import('/api/enterprise.workbenches/work-ui-client.js').then(module => {
          if (!disposed) module.createWorkUi(React, primitives).apply(scoped)
        }).catch(error => { if (!disposed) console.error('[enterprise-work-ui] Client module failed to load', error) })
        return () => { disposed = true }
      })
    }

    function bindEnterpriseWelcomeCases(ctx) {
      let disposed = false, cleanup
      const controller = new AbortController()
      import('/api/enterprise.workbenches/welcome-cases-client.js').then(async module => {
        if (disposed) return
        const response = await fetch('/api/enterprise.workbenches/welcome-cases.json', { signal: controller.signal })
        if (!response.ok) throw new Error('Welcome catalog unavailable.')
        const catalog = await response.json()
        if (!disposed) cleanup = module.mountWelcomeCases(React, ctx, catalog)
      }).catch(error => { if (!disposed) console.error('[enterprise-welcome] Client module failed to load', error) })
      return () => { disposed = true; controller.abort(); cleanup?.() }
    }

    function bindEnterpriseWorkbenchCollection(ctx) {
      return ctx.inject?.(['desktopWorkbenches'], scoped => {
        let disposed = false, cleanup
        import('/api/enterprise.workbenches/client.js').then(module => {
          if (!disposed) cleanup = module.mountCollections(React, scoped, scoped.desktopWorkbenches)
        }).catch(error => { if (!disposed) console.error('[enterprise-workbench] Client module failed to load', error) })
        return () => { disposed = true; cleanup?.() }
      })
    }

    function createPricingHintStore() {
      let hints = new Map()
      let version = 0
      const listeners = new Set()
      return {
        ingest(state) {
          const next = new Map()
          if (state?.connected === true && Array.isArray(state.models)) {
            for (const model of state.models) {
              if (typeof model?.id === 'string' && model.pricing_hint) next.set(model.id, model.pricing_hint)
            }
          }
          const unchanged = next.size === hints.size && [...next].every(([id, hint]) => {
            const current = hints.get(id)
            return current?.ratio === hint.ratio && current.base === hint.base && current.free === hint.free
          })
          if (unchanged) return
          hints = next
          version += 1
          for (const listener of [...listeners]) listener()
        },
        get: (id) => hints.get(id),
        entries: () => hints.entries(),
        get size() { return hints.size },
        version: () => version,
        subscribe(listener) {
          listeners.add(listener)
          return () => { listeners.delete(listener) }
        }
      }
    }

    // Tag primitive palettes (dsh-client-ui-primitives Tag.module.css), applied to generated content.
    const RATIO_TONES = {
      neutral: 'background: var(--dsw-alias-bg-module-platform); color: var(--dsw-alias-label-secondary);',
      info: 'background: color-mix(in srgb, var(--dsw-alias-state-business-primary) 10%, transparent); color: var(--dsw-alias-state-business-primary);',
      success: 'background: color-mix(in srgb, var(--dsw-alias-state-success-primary) 10%, transparent); color: var(--dsw-alias-state-success-primary);'
    }
    const MODEL_RATIO_STYLE_ID = 'dsh-desktop-enterprise-model-ratio'

    /** A CSS string literal; ids and copy come from the server and the locale, never raw into CSS. */
    function cssString(value) {
      return `"${String(value).replace(/[\\"]/g, '\\$&').replace(/[\n\r\f]/g, ' ')}"`
    }

    /** Ratio badges for BiSheng model names, keyed by the picker's provider and model attributes. */
    function modelRatioCss(hints, t) {
      const owner = `[data-provider-id=${cssString(BISHENG_PROVIDER_ROUTE)}]`
      const rules = []
      for (const [id, hint] of hints.entries()) {
        // The picker is narrow: the base model reads a plain "1.00x" here; the account page names it.
        const badge = hint && !hint.free && hint.ratio ? { text: `${hint.ratio}x`, tone: hint.base ? 'info' : 'neutral' } : pricingHintBadge(hint, t)
        if (!badge) continue
        rules.push(`${owner}[data-model-id=${cssString(id)}]::after { content: ${cssString(badge.text)}; ${RATIO_TONES[badge.tone]} }`)
      }
      if (!rules.length) return ''
      return `${owner}[data-model-id]::after { display: inline-block; margin-left: 6px; padding: 1px 8px; border-radius: 999px; font-size: 11px; line-height: 17px; font-weight: 500; white-space: nowrap; vertical-align: baseline; font-variant-numeric: tabular-nums; }\n${rules.join('\n')}`
    }

    /**
     * Show the credit ratio after BiSheng model names in the Work model picker. The label slot is
     * single-kind and the bundled DeepSeek 1017 badge lives there, so the ratio does not take the slot:
     * the picker wraps every name in `data-provider-id` / `data-model-id`, which its README offers for
     * styling without replacing the component. Both badges therefore show; signed out, on an older
     * BiSheng server, or without enterprise models the style is empty.
     */
    function bindModelPricingLabel(locale, hints) {
      const t = locale.bind(NS)
      const update = () => {
        let style = document.getElementById(MODEL_RATIO_STYLE_ID)
        if (!style) {
          style = document.createElement('style')
          style.id = MODEL_RATIO_STYLE_ID
          style.setAttribute('data-plugin-css', 'dsh-desktop-enterprise')
          document.head.appendChild(style)
        }
        const css = modelRatioCss(hints, t)
        if (style.textContent !== css) style.textContent = css
      }
      const unsubscribeHints = hints.subscribe(update)
      const unsubscribeLocale = locale.subscribe?.(update)
      update()
      return () => { unsubscribeHints(); unsubscribeLocale?.(); document.getElementById(MODEL_RATIO_STYLE_ID)?.remove() }
    }

    let accountActionEpoch = 0
    const actionOwner = {}
    const observeAction = event => {
      if (event.detail?.actionStarted && event.detail.source !== actionOwner) accountActionEpoch++
    }
    const staleAccountAction = () => Object.assign(new Error('Account action superseded.'), { staleAccountAction: true })
    function pricingHintBadge(hint, t) {
      if (!hint) return null
      if (hint.free) return { text: t('ratioFree'), tone: 'success' }
      if (!hint.ratio) return null
      return hint.base
        ? { text: `${hint.ratio}x · ${t('ratioBase')}`, tone: 'info' }
        : { text: `${hint.ratio}x`, tone: 'neutral' }
    }

    // An explicit null is a removed profile photo. Older sessions only carry avatar_url.
    function accountAvatar(user, profile) {
      const src = user?.avatar !== undefined ? user.avatar : profile?.avatar || user?.avatar_url
      return typeof src === 'string' && /^https?:\/\//i.test(src) ? src : null
    }

    function accountIdentity(account) {
      return account?.connected ? JSON.stringify([
        account.connectionKey ?? account.base, account.tenant?.id, account.user?.id ?? account.user?.username
      ]) : null
    }

    function useDisplayProfile(identity) {
      const [profile, setProfile] = useState()
      useEffect(() => {
        const bridge = window.dshEnterpriseChat
        if (!identity || !bridge?.profile) return
        let revision = 0
        const read = async () => {
          const request = ++revision
          try {
            const data = await bridge.profile()
            if (request === revision) setProfile({ identity, data })
          } catch {
            // The broker identity remains usable when optional display fields are unavailable.
            if (request === revision) setProfile(undefined)
          }
        }
        const unsubscribe = bridge.onProfileChanged?.(read)
        void read()
        return () => { revision++; unsubscribe?.() }
      }, [identity])
      return identity && profile?.identity === identity ? profile.data : undefined
    }

    function openEnterpriseSettingsSection() {
      if (typeof window === 'undefined' || typeof window.dispatchEvent !== 'function') return
      const dispatch = () => window.dispatchEvent(
        new CustomEvent(OPEN_SETTINGS_SECTION_EVENT, { detail: { id: ENTERPRISE_SECTION_ID } })
      )
      dispatch()
      window.setTimeout(dispatch, 0)
    }

    function bindEnterpriseModelSync(onState) {
      let pending, disposed = false, resync = false
      const sync = () => {
        if (disposed || document.visibilityState !== 'visible' || pending) return
        const controller = new AbortController()
        const timeout = window.setTimeout(() => controller.abort(), 30_000)
        pending = { controller, timeout }
        void api('/api/enterprise.models.refresh', {}, controller.signal).then(state => {
          if (!disposed) onState?.(state)
        }).catch(error => {
          if (!disposed && !controller.signal.aborted) console.warn('[enterprise-models] Catalog refresh failed', error)
        }).finally(() => {
          window.clearTimeout(timeout)
          if (pending?.controller === controller) pending = undefined
          if (resync && !disposed) { resync = false; sync() }
        })
      }
      const accountChanged = () => { if (pending) resync = true; else sync() }
      window.addEventListener('focus', sync)
      document.addEventListener('visibilitychange', sync)
      window.addEventListener(ACCOUNT_CHANGED_EVENT, accountChanged)
      sync()
      return () => {
        disposed = true
        pending?.controller.abort()
        window.clearTimeout(pending?.timeout)
        window.removeEventListener('focus', sync)
        document.removeEventListener('visibilitychange', sync)
        window.removeEventListener(ACCOUNT_CHANGED_EVENT, accountChanged)
      }
    }

    async function api(path, body, signal) {
      const authorization = path === '/api/enterprise.login.start' || path === '/api/enterprise.deep-link.confirm'
      const mutation = authorization || ['/api/enterprise.logout', '/api/enterprise.refresh', '/api/enterprise.login.manual'].includes(path)
      if (mutation) { accountActionEpoch++; window.dispatchEvent(new CustomEvent(ACCOUNT_CHANGED_EVENT, { detail: { actionStarted: true, source: actionOwner } })) }
      const actionEpoch = accountActionEpoch
      try {
        const response = await fetch(path, {
          method: body === undefined ? 'GET' : 'POST',
          credentials: 'same-origin',
          signal,
          headers: body === undefined ? {} : { 'content-type': 'application/json' },
          ...(body === undefined ? {} : { body: JSON.stringify(body) })
        })
        let invalidJson = false
        const payload = await response.json().catch(() => { invalidJson = true; return {} })
        if (!response.ok || payload.ok === false) {
          if (mutation && actionEpoch !== accountActionEpoch) throw staleAccountAction()
          const failure = new Error(payload.error || `Request failed (${response.status})`)
          if (typeof payload.errorCode === 'string' && payload.errorCode) failure.errorCode = payload.errorCode
          else if (invalidJson && response.status === 404 && path.startsWith('/api/enterprise.market.')) failure.errorCode = 'market_endpoint_unavailable'
          throw failure
        }
        if (mutation) {
          if (signal?.aborted || actionEpoch !== accountActionEpoch) throw staleAccountAction()
          // Authorization has its own success contract. Notify readers independently;
          // a failed display-state read must never discard a usable login URL.
          if (authorization) {
            window.dispatchEvent(new CustomEvent(ACCOUNT_CHANGED_EVENT))
            return payload
          }
          let latest
          try {
            latest = await api('/api/enterprise.state', undefined, signal)
          } catch (cause) {
            if (signal?.aborted || actionEpoch !== accountActionEpoch) throw staleAccountAction()
            // A confirmed sign-out must clear the identity even if its display read fails.
            // Connected refresh/manual snapshots are not safe substitutes for a fresh read.
            if (path !== '/api/enterprise.logout' || payload.connected !== false) throw cause
            latest = payload
          }
          if (signal?.aborted || actionEpoch !== accountActionEpoch) throw staleAccountAction()
          window.dispatchEvent(new CustomEvent(ACCOUNT_CHANGED_EVENT))
          // Prefer authoritative current state; only confirmed logout has a safe fallback.
          if (typeof payload.connected === 'boolean') return latest
        }
        return payload
      } catch (cause) {
        if (mutation && actionEpoch !== accountActionEpoch) throw staleAccountAction()
        throw cause
      }
    }

    function usageText(usage, language, t) {
      if (!usage || usage.source === 'unavailable' || usage.quota_state === 'unavailable') return null
      const { limit, used } = usage
      const formatter = new Intl.NumberFormat(language || 'en', { minimumFractionDigits: 1, maximumFractionDigits: 1 })
      if (usage.quota_state === 'exhausted' || limit === 0) return formatter.format(0)
      if (limit === -1) return t('unlimitedUsage')
      if (!Number.isFinite(used) || used < 0) return null
      if (limit === null) return t('unlimitedUsage')
      if (!Number.isFinite(limit) || limit < 0) return null
      return formatter.format(Math.max(0, limit - used) / 1_000_000)
    }

    function readLastBase() {
      try {
        return localStorage.getItem(LAST_BASE_KEY) || undefined
      } catch {
        return undefined
      }
    }

    function rememberBase(value) {
      if (typeof value !== 'string' || !value.trim()) return
      try {
        localStorage.setItem(LAST_BASE_KEY, value.trim())
      } catch {}
    }

    const LEGACY_ACCOUNT_PHRASES = {
      'session revoked': 'session_revoked',
      'dsh session revoked': 'session_revoked',
      'session expired': 'session_expired',
      'dsh session expired': 'session_expired',
      'invalid access token': 'invalid_access_token',
      'invalid dsh access token': 'invalid_access_token',
      'invalid refresh token': 'invalid_refresh_token',
      'invalid refresh token; sign in again': 'invalid_refresh_token',
      'refresh token reused': 'refresh_token_reused',
      'refresh token reuse detected; sign in again': 'refresh_token_reused',
      'authorization unavailable': 'authorization_unavailable',
      'dsh authorization is temporarily unavailable': 'authorization_unavailable',
      'seat not assigned': 'seat_not_assigned',
      'seat revoked': 'seat_revoked',
      'dsh seat revoked': 'seat_revoked',
      'invalid grant': 'invalid_grant',
      'pkce verification failed': 'pkce_verification_failed',
      'authorization expired': 'authorization_expired',
      'operating-system secure storage is unavailable': 'secureRetry',
      'authorization conflict': 'authorization_conflict',
      'user disabled': 'user_disabled',
      'tenant unavailable': 'tenant_unavailable',
      'dsh disabled': 'dsh_disabled',
      'model not allowed': 'model_not_allowed',
      'too many requests': 'too_many_requests',
      'internal error': 'internal_error',
      'could not reach the enterprise platform': 'network_error',
      'could not reach the bisheng platform': 'network_error',
      'the bisheng platform address is not a valid url': 'invalid_platform_url',
      'bisheng dsh contract version is incompatible with this desktop build': 'contract_incompatible',
      'enterprise credential vault could not be decrypted': 'vault_decrypt_failed'
    }

    function accountErrorCopy(code, t) {
      if (typeof code !== 'string' || !code) return ''
      const value = t(code)
      return typeof value === 'string' && value !== code ? value : ''
    }

    function formatEnterpriseSettingsError(failure, errorCode, t) {
      const text = typeof failure === 'string' ? failure.trim() : ''
      const code = typeof errorCode === 'string' ? errorCode.trim() : ''
      if (code && code !== 'request_failed') {
        const known = accountErrorCopy(code, t)
        if (known) return known
      }
      if (!code || code === 'request_failed' || code === 'BAD_REQUEST') {
        const phrase = text.trim().replace(/\.$/u, '').trim().toLowerCase()
        const legacy = accountErrorCopy(LEGACY_ACCOUNT_PHRASES[phrase], t)
        if (legacy) return legacy
      }
      if (/<[a-z!/][^>]*>/iu.test(text)) return accountErrorCopy('invalid_response', t)
      return text
        .replace(/<[^>]*>/gu, ' ')
        .replace(/[\u0000-\u001f\u007f]/gu, ' ')
        .replace(/\s+/gu, ' ')
        .trim()
        .slice(0, 300)
    }

    function failureParts(cause) {
      const message = cause instanceof Error ? cause.message : String(cause)
      const code = typeof cause === 'object' && cause !== null && typeof cause.errorCode === 'string'
        ? cause.errorCode
        : ''
      return { message, code }
    }

    function readUiLanguage() {
      return typeof document === 'object' && document.documentElement?.lang
        ? document.documentElement.lang
        : 'en'
    }

    function createVisionIcon() {
      return h('svg', {
        width: 14,
        height: 14,
        viewBox: '0 0 24 24',
        fill: 'none',
        stroke: 'currentColor',
        strokeWidth: 1.5,
        strokeLinecap: 'round',
        strokeLinejoin: 'round',
        'aria-hidden': 'true'
      },
        h('path', { d: 'M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z' }),
        h('circle', { cx: 12, cy: 12, r: 3 }))
    }

    function modelDisplayParts(displayName) {
      const separator = displayName.indexOf(' / ')
      if (separator > 0 && displayName.slice(separator + 3).trim()) {
        return { provider: displayName.slice(0, separator).trim(), name: displayName.slice(separator + 3).trim() }
      }
      return { provider: '', name: displayName }
    }

    function createAccountIcon() {
      return h('svg', {
        width: 20, height: 20, viewBox: '0 0 24 24', fill: 'none',
        stroke: 'currentColor', strokeWidth: 1.5, strokeLinecap: 'round',
        'aria-hidden': 'true'
      }, h('circle', { cx: 12, cy: 8, r: 3.5 }),
      h('path', { d: 'M5 21v-2a7 7 0 0 1 14 0v2' }))
    }

    function isModelAvailable(state, usage) {
      return state.modelsAvailable === true
        && usage?.quota_state === 'available'
        && usage.source !== 'unavailable'
        && (usage.limit === -1 || (Number.isFinite(usage.used) && usage.used >= 0
          && (usage.limit === null || (Number.isFinite(usage.limit) && usage.used < usage.limit))))
    }

    function renderModelRow(model, state, language, t) {
      const display = modelDisplayParts(model.display_name)
      const usage = state.usage
      const vision = model.capabilities?.vision === true
        ? h('span', { className: 'dshEnterpriseModelVision', title: t('visionHint') },
          createVisionIcon(),
          t('vision'))
        : null
      const badge = pricingHintBadge(model.pricing_hint, t)
      const ratio = badge
        ? h('span', { className: 'dshEnterpriseModelRatio', title: t('ratioHint') }, badge.text)
        : null

      return h('li', { key: model.id },
        h('span', { className: 'dshEnterpriseModelIdentity' },
          h('span', { className: 'dshEnterpriseModelTitle' },
            h('span', { className: 'dshEnterpriseModelName', title: model.display_name }, display.name),
            isModelAvailable(state, usage) ? h('span', {
              className: 'dshEnterpriseModelStatus', role: 'img',
              title: t('modelAvailable'), 'aria-label': t('modelAvailable')
            }) : null),
          display.provider || vision || ratio ? h('span', { className: 'dshEnterpriseModelDetails' },
            display.provider ? h('span', { className: 'dshEnterpriseModelProvider' }, display.provider) : null,
            vision,
            ratio) : null))
    }

    function EnterpriseInput({ label, onChange, isDisabled, ...props }) {
      return h('label', { className: 'dshEnterpriseLabel' }, label,
        h('input', { ...props, disabled: isDisabled, className: 'dshEnterpriseInput', onChange: event => onChange(event.target.value) }))
    }

    function EnterpriseSection({ t, renderSlot, controls }) {
      const Button = controls?.Button ?? PrimitiveButton
      const Input = controls?.Input ?? EnterpriseInput
      const buttonStyle = (variant, className) => controls?.Button ? { variant } : { className }
      const [state, setState] = useState(null)
      const [manualBase, setBase] = useState(readLastBase)
      const [ticket, setTicket] = useState('')
      const [manualFallbackReady, setManualFallbackReady] = useState(false)
      const [busy, setBusy] = useState(false)
      const [error, setError] = useState('')
      const [errorCode, setErrorCode] = useState('')
      const [confirmation, setConfirmation] = useState(null)
      const stateRef = useRef(null)
      const lifetime = useRef({ alive: true, revision: 0, failure: null })
      const [imageAttempt, setImageAttempt] = useState(0)
      const clearFailure = () => {
        setError('')
        setErrorCode('')
      }
      const showFailure = (cause) => {
        const failure = failureParts(cause)
        setError(failure.message)
        setErrorCode(failure.code)
      }
      const applyAccountState = useCallback((next) => {
        if (!next || (Number.isFinite(next.revision) && Number.isFinite(stateRef.current?.revision) && next.revision < stateRef.current.revision)) return
        const key = accountIdentity(next)
        if (lifetime.current.identity !== key) {
          lifetime.current.modelRequest?.abort()
          lifetime.current.failure = null
          setImageAttempt(value => value + 1)
        }
        lifetime.current.identity = key
        stateRef.current = next
        setState(next)
        if (next?.connected === true) setConfirmation(null)
      }, [])

      const refreshState = useCallback(async (reason, retryImage = false) => {
        const current = lifetime.current
        // Background local reads must not cancel the higher-priority profile operation.
        if (current.profile) {
          current.readAfterProfile = true
          current.retryAfterProfile ||= retryImage || reason === 'account' || reason === 'foreground'
          return current.profile
        }
        current.request?.abort()
        const request = new AbortController(), revision = ++current.revision
        current.request = request
        const task = (async () => {
          try {
            const next = await api(reason ? '/api/enterprise.profile.refresh' : '/api/enterprise.state', reason ? { reason } : undefined, request.signal)
            if (!current.alive || request.signal.aborted || revision !== current.revision) return
            const previousIdentity = current.identity
            applyAccountState(next)
            const identityChanged = previousIdentity !== undefined && previousIdentity !== current.identity
            const retry = retryImage || current.retryAfterProfile || reason === 'account' || reason === 'foreground'
            current.retryAfterProfile = false
            if (retry) { current.failure = null; setImageAttempt(value => value + 1) }
            if (reason || identityChanged) window.dispatchEvent(new CustomEvent(ACCOUNT_CHANGED_EVENT, { detail: { source: current, retryImage: retry, identityChanged } }))
            if (next.base) { setBase(next.base); rememberBase(next.base) }
            return next
          } catch (cause) {
            if (!current.alive || request.signal.aborted || revision !== current.revision) return
            throw cause
          }
        })()
        if (reason) current.profile = task
        try { return await task } finally {
          if (current.profile === task) {
            current.profile = null
            if (current.readAfterProfile && current.alive) { const retry = current.retryAfterProfile; current.readAfterProfile = false; current.retryAfterProfile = false; void refreshState(undefined, retry).catch(() => {}) }
          }
        }
      }, [applyAccountState])

      const imageFailed = src => {
        const current = lifetime.current
        if (current.failure?.src === src && Date.now() - current.failure.at < 60_000) return
        current.failure = { src, at: Date.now() }
        // Image-triggered success does not reset the failed image: only an explicit retry can remount it.
        void refreshState('image').catch(() => { /* Keep fallback until the next user/foreground event. */ })
      }

      const inspectDeepLink = useCallback(async (url) => {
        setBusy(true)
        clearFailure()
        try {
          const inspected = {
            ...(await api('/api/enterprise.deep-link.inspect', { url })),
            fromDeepLink: true
          }
          const current = stateRef.current
          if (
            current?.base === inspected.base
            && (current.phase === 'authorizing' || current.connected === true)
          ) return
          setConfirmation(inspected)
        } catch (cause) {
          if (lifetime.current.alive && !cause?.staleAccountAction) showFailure(cause)
        } finally {
          if (lifetime.current.alive) setBusy(false)
        }
      }, [])

      useEffect(() => {
        const current = lifetime.current
        current.alive = true
        window.addEventListener(ACCOUNT_CHANGED_EVENT, observeAction)
        const changed = event => {
          if (event.detail?.source === current) return
          if (event.detail?.actionStarted || event.detail?.identityChanged) {
            current.request?.abort(); current.revision++; current.profile = null
            if (event.detail?.actionStarted) return
          }
          // Events invalidate; their response snapshots are never authoritative.
          void refreshState(undefined, event.detail?.retryImage === true).catch(() => {})
        }
        window.addEventListener(ACCOUNT_CHANGED_EVENT, changed)
        refreshState('account').catch(() => {
          // Profile freshness is best effort; a local read keeps sign-in usable offline.
          if (current.alive) void refreshState().catch(cause => { if (current.alive) showFailure(cause) })
        })
        let accountRevision
        const unsubscribeAccount = window.dshEnterpriseChat?.subscribe?.(next => {
          if (!next.connected || !Number.isFinite(next.accountRevision) || next.accountRevision === accountRevision) return
          accountRevision = next.accountRevision
          // The native event only invalidates the local broker snapshot.
          if (accountRevision !== stateRef.current?.revision) void refreshState().catch(() => {})
        })
        const bridge = window.dshDesktopEnterprise
        const unsubscribeProfile = window.dshEnterpriseChat?.onProfileChanged?.(() => {
          void refreshState().catch(() => { /* Keep the last known profile. */ })
        })
        const unsubscribe = bridge?.onLoginLink?.((url) => {
          openEnterpriseSettingsSection()
          bridge.consumeLoginLink?.()
          void inspectDeepLink(url)
        })
        return () => {
          current.alive = false; current.revision++; accountActionEpoch++; current.request?.abort(); current.modelRequest?.abort()
          unsubscribeAccount?.(); unsubscribeProfile?.()
          unsubscribe?.(); window.removeEventListener(ACCOUNT_CHANGED_EVENT, changed)
          window.removeEventListener(ACCOUNT_CHANGED_EVENT, observeAction)
        }
      }, [inspectDeepLink, refreshState, applyAccountState])

      useEffect(() => {
        setManualFallbackReady(false)
        setTicket('')
        if (state?.phase !== 'authorizing' || !state?.loginExpiresAt) return undefined
        const timer = window.setTimeout(() => setManualFallbackReady(true), MANUAL_FALLBACK_DELAY_MS)
        return () => window.clearTimeout(timer)
      }, [state?.phase, state?.loginExpiresAt])

      useEffect(() => {
        const phase = state?.phase
        const intervalMs = ['authorizing', 'refreshing'].includes(phase)
          ? 1_000
          : phase === 'connected' || state?.connected
            ? 30_000
            : 60_000
        const timer = window.setInterval(() => {
          refreshState().catch(() => {})
        }, intervalMs)
        return () => window.clearInterval(timer)
      }, [state?.phase, state?.connected, refreshState])

      async function run(operation) {
        setBusy(true)
        clearFailure()
        try {
          await operation()
        } catch (cause) {
          if (lifetime.current.alive && !cause?.staleAccountAction) showFailure(cause)
        } finally {
          if (lifetime.current.alive) setBusy(false)
        }
      }

      function openAuthorization(result) {
        window.open(result.authorizationUrl, '_blank', 'noopener,noreferrer')
      }

      const connected = state?.connected === true
      const configuredBase = state?.configuredBase
      const base = configuredBase ?? manualBase ?? state?.defaultBase ?? ''
      const models = Array.isArray(state?.models) ? state.models : []
      const language = readUiLanguage()
      const userLabel = [state?.user?.display_name, state?.user?.username, state?.user?.id].find(value => typeof value === 'string' && value.trim()) || '—'
      const usageIdentity = accountIdentity(state)
      const denied = ['model_not_allowed', 'FORBIDDEN', 'forbidden', 'access_denied'].includes(state?.errorCode)
      const networkFailure = ['network_error', 'timeout', 'ETIMEDOUT', 'ECONNRESET'].includes(state?.errorCode)
      const cachedModels = connected && state.modelsAvailable && models.length > 0 && state.errorCode === 'catalog_stale'
      const catalogOffline = connected && !state.modelsAvailable && !denied && (
        state.phase === 'degraded' || networkFailure || models.length > 0
      )
      const retryModels = () => run(async () => {
        const current = lifetime.current
        const epoch = accountActionEpoch
        const request = new AbortController()
        current.modelRequest?.abort()
        current.modelRequest = request
        const timeout = window.setTimeout(() => request.abort(), 30_000)
        try {
          const next = await api('/api/enterprise.models.refresh', {}, request.signal)
          if (!current.alive || request.signal.aborted || epoch !== accountActionEpoch) return
          if (next.connected && accountIdentity(next) !== usageIdentity) return
          applyAccountState(next)
        } catch (cause) {
          if (current.alive && request === current.modelRequest && current.identity === usageIdentity && epoch === accountActionEpoch) {
            throw cause?.errorCode ? cause : Object.assign(new Error('Model refresh failed'), { errorCode: 'retryModelsFailed' })
          }
        } finally {
          window.clearTimeout(timeout)
          if (current.modelRequest === request) current.modelRequest = undefined
        }
      })

      const logoutButton = connected && h(Button, {
        variant: 'ghost', size: 'md',
        className: 'dshEnterpriseLogout', disabled: busy,
        onClick: () => run(async () => {
          const next = await api('/api/enterprise.logout', {})
          setConfirmation(null)
          applyAccountState(next)
        })
      }, t('logout'))
      const accountContent = connected
        ? h(React.Fragment, null,
          h('div', { className: 'dshEnterpriseSectionHeader' },
            h('h3', null, t('managedModels')),
            h(Button, {
              ...buttonStyle('ghost', 'dshEnterpriseIconButton'),
              type: 'button',
              title: t('refresh'),
              'aria-label': t('refresh'),
              disabled: busy,
              onClick: () => run(async () => applyAccountState(await api('/api/enterprise.refresh', {})))
            }, h('span', { 'aria-hidden': 'true' }, '↻'))),
          (catalogOffline || cachedModels) && h('div', { className: 'dshEnterpriseHint', role: 'status' },
            h('p', null, t(cachedModels ? 'cachedModels' : 'modelsOffline')),
            h(Button, { type: 'button', disabled: busy, onClick: retryModels }, t('retryModels'))),
          models.length && !denied
            ? h('ul', { className: `dshEnterpriseModels${state.modelsAvailable ? '' : ' paused'}` },
              ...models.map((model) => renderModelRow(model, state, language, t)))
            : !catalogOffline && h('p', { className: 'dshEnterpriseHint' }, t('noModels')))
        : h(React.Fragment, null,
          h('div', { style: { marginTop: 16 } },
            h(Input, {
              label: t('platform'),
              type: 'url',
              inputMode: 'url',
              autoComplete: 'url',
              'aria-describedby': 'dsh-enterprise-platform-help',
              placeholder: 'https://platform.example.com',
              value: state ? base : '',
              isDisabled: !state || Boolean(configuredBase),
              onChange: value => {
                if (configuredBase) return
                setBase(value)
                rememberBase(value)
              }
            })),
          h('p', { id: 'dsh-enterprise-platform-help', className: 'dshEnterpriseLoginHelp' }, t('platformHelp')),
          state?.secureStorageAvailable === false && state?.storageMode !== 'session'
            ? h('p', { className: 'dshEnterpriseError', role: 'alert' }, t('secureUnavailable'))
            : h(React.Fragment, null,
              state?.phase === 'authorizing'
                ? h('div', { className: 'dshEnterprisePending', role: 'status', 'aria-live': 'polite' },
                  h('div', { className: 'dshEnterprisePendingCopy' },
                    h('span', null, t('loggingIn')),
                    h('p', { className: 'dshEnterpriseLoginHelp' }, t('authorizationHelp'))),
                  h('span', { className: 'dshEnterprisePendingSpinner', 'aria-hidden': 'true' }, '↻'))
                : h('p', { className: 'dshEnterpriseLoginHelp' }, t('browserHelp')),
              h('div', { className: 'dshEnterpriseActions' },
                h(Button, {
                  variant: 'primary',
                  disabled: !state || busy || !base.trim(),
                  onClick: () => run(async () => {
                    if (!configuredBase) rememberBase(base)
                    const inspected = await api('/api/enterprise.base.inspect', { base })
                    if (inspected.insecurePrivateHttp) {
                      setConfirmation({ base: inspected.base, insecurePrivateHttp: true })
                      return
                    }
                    const result = await api('/api/enterprise.login.start', { base: inspected.base })
                    if (!configuredBase) setBase(result.base)
                    openAuthorization(result)
                    await refreshState()
                  })
                }, state?.phase === 'authorizing' ? t('loginAgain') : t('login')))))

      const manualFallback = !connected && manualFallbackReady && base === state?.base
        ? h('div', { className: 'dshEnterpriseManual' },
          h('p', { className: 'dshEnterpriseLoginHelp' }, t('manualHelp')),
          h(Input, {
            label: t('ticket'),
            type: 'text',
            autoComplete: 'one-time-code',
            value: ticket,
            onChange: setTicket
          }),
          h('div', { className: 'dshEnterpriseActions' },
            h(Button, {
              ...buttonStyle('secondary', 'dshEnterpriseButton'),
              type: 'button',
              disabled: busy || !ticket.trim(),
              onClick: () => run(async () => {
                applyAccountState(await api('/api/enterprise.login.manual', { identityTicket: ticket.trim() }))
                setTicket('')
              })
            }, t('submitTicket'))))
        : null

      const failure = error
        ? !catalogOffline && errorCode === 'retryModelsFailed' ? '' : formatEnterpriseSettingsError(error, errorCode, t)
        : cachedModels || (catalogOffline && (!state.errorCode || networkFailure))
          ? '' : formatEnterpriseSettingsError(state?.error, state?.errorCode, t)
      const errorPanel = failure && !(state?.secureStorageAvailable === false && state?.storageMode !== 'session' && failure === t('secureRetry'))
        ? h('p', { className: 'dshEnterpriseError', role: 'alert' }, failure)
        : null

      const confirmationPanel = confirmation && !connected
        ? h('div', { className: 'dshEnterpriseConfirm', role: 'dialog', 'aria-modal': 'true' },
          h('h3', null, confirmation.insecurePrivateHttp ? t('insecureTitle') : t('confirmTitle')),
          h('p', { className: 'dshEnterpriseHint' }, confirmation.insecurePrivateHttp ? t('insecureLead') : t('confirmLead')),
          h('strong', null, confirmation.base),
          h('div', { className: 'dshEnterpriseActions' },
            h(Button, {
              ...buttonStyle('primary', 'dshEnterpriseButton primary'),
              disabled: busy,
              onClick: () => run(async () => {
                const path = confirmation.fromDeepLink
                  ? '/api/enterprise.deep-link.confirm'
                  : '/api/enterprise.login.start'
                const result = await api(path, {
                  base: confirmation.base,
                  ...(confirmation.insecurePrivateHttp ? { confirmInsecurePrivateHttp: true } : {})
                })
                setConfirmation(null)
                if (!configuredBase) {
                  setBase(result.base)
                  rememberBase(result.base)
                }
                openAuthorization(result)
                await refreshState()
              })
            }, confirmation.insecurePrivateHttp ? t('insecureConfirm') : t('confirm')),
            h(Button, {
              ...buttonStyle('secondary', 'dshEnterpriseButton'),
              disabled: busy,
              onClick: () => setConfirmation(null)
            }, t('cancel'))))
        : null

      const openWorkspaceLink = connected && state?.base
        ? h('a', {
            className: 'dshEnterpriseWorkspaceBtn',
            href: `${state.base.replace(/\/+$/u, '')}/workspace/`,
            target: '_blank',
            rel: 'noopener noreferrer'
          },
            t('openWorkspace'),
            h('span', { className: 'dshEnterpriseWorkspaceIcon', 'aria-hidden': 'true' }, '↗')
          )
        : null

      const usageProps = connected && {
        identity: state.user, userLabel,
        avatar: accountAvatar(state.user), controls, usageIdentity, imageAttempt, imageFailed,
        credits: usageText(state.usage, language, t) ?? t('usageUnavailable'),
        creditsLabel: t('usageLabel'),
        creditsHelp: t('creditsHelp'),
        usage: state.usage,
        models: h('section', { className: 'dshEnterpriseManagedModels' }, accountContent)
      }
      const fallback = connected && h(Usage, { ...usageProps, t: settingsTranslate })
      return h('section', { className: 'dshEnterprise' },
        h('div', { className: 'dshEnterpriseTitleRow' },
          h('h2', null, t(connected ? 'title' : 'signInTitle')),
          openWorkspaceLink),
        connected ? null : h('p', { className: 'dshEnterpriseLoginIntro' }, t('signInIntro')),
        connected && (typeof renderSlot === 'function' ? renderSlot('desktop.account.usage', usageProps, { fallback }) : fallback),
        connected ? logoutButton : accountContent,
        manualFallback,
        errorPanel,
        confirmationPanel)
    }

    const inject = ['slots', 'locale']

    function bindWorkToolChanges() {
      const bridge = window.dshEnterpriseChat
      if (!bridge?.onToolsChanged) return undefined
      const controller = new AbortController()
      const unsubscribe = bridge.onToolsChanged(() => {
        void fetch('/api/enterprise.work-tools', {
          method: 'POST', headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ operation: 'refresh' }), signal: controller.signal
        }).then(async response => {
          if (!response.ok) throw new Error(`HTTP ${response.status}`)
          await response.body?.cancel()
        }).catch(error => {
          if (controller.signal.aborted) return
          console.warn('Enterprise tool refresh failed; the next model request will retry.', error)
        })
      })
      return () => { unsubscribe(); controller.abort() }
    }

    const DESKTOP_SETTINGS_NS = 'dsh-desktop-enterprise-settings'
    const DESKTOP_SETTINGS_COPY = {
      zh: {
        creatorHint: '通过对话编写插件、添加功能，或组合工具和提示词创建自己的模式。',
        repairHint: '提供故障排查手册和可撤销的修复工具。',
        compatibilityHint: '新版本发布后，检查已安装和自行开发的插件是否需要更新。',
        openFolder: '在文件管理器中打开', folderFailed: '无法打开此会话的工作目录。',
        accountMenu: '账号菜单', enterpriseAccount: '企业账号', signedOut: '未登录', deviceOnly: '本机模式', signInHint: '登录后可使用企业功能', identityLoading: '正在读取账号…', identityError: '暂时无法读取账号', settings: '设置', accountSettings: '账号设置', activityProfile: '个人活动档案', brandAppearance: '品牌主题与强调色', themeDark: '切换深色模式', themeLight: '切换浅色模式', workspaceSubtitle: 'LUOKUI AI 企业工作台', approvals: '消息', approvalsPending: '待处理审批', login: '登录企业账号', logout: '退出登录', logoutBody: '退出后需要重新登录企业账号。本机设置、已安装插件和本地数据保留。', logoutFailed: '退出登录未完成，请重试。', cancel: '取消', again: '重试', close: '关闭', loggingOut: '正在退出登录…',
        contributionTitle: '今年的贡献', contributionUnit: '次', metricTotalTokens: '累计词元', metricPeakTokens: '峰值词元', metricStreak: '最长连续记录', days: '{count} 天',
        modeWeek: '每周', modeMonth: '每月', modeYear: '每年', heatmapAria: '用量活动热力图', heatmapTokens: '{count} Token', heatmapMessages: '{count} 条消息',
        trendTitle: '词元', trendAria: '词元趋势', today: '今天',
        generalPreferences: '外观与语言', generalInteraction: '交互',
        toolList: '企业授权工具', toolRefresh: '刷新目录', toolEmpty: '当前账号暂无可用工具。', toolFailed: '无法加载工具目录，请重试。',
        phone: '连接手机', phoneError: '无法打开手机配对窗口，请重试。',
        updateHint: '开发版不支持检查更新，请使用已安装的正式版。',
        unlimitedUsage: '不限额度', creditsRemaining: '剩余积分', creditsUnavailable: '积分暂不可用',
        activity: '用量活动', period: '统计范围：{start} — {end}', less: '少', more: '多', totalTokens: '累计 Token', totalMessages: '累计消息',
        tokenWan: '{value}万', tokenYi: '{value}亿', numberLocale: 'zh-CN', modelUsage: '模型用量', tokens: 'Token 用量', messages: '消息数', storage: '个人存储空间', unlimited: '不限', storageValue: '已使用 {used} / {limit}', breakdown: '输入 {input} Token · 输出 {output} Token', missingUsage: '{count} 条记录缺少 Token 用量', usageError: '用量统计加载失败，请重试。', storageError: '存储空间加载失败，请重试。', noUsage: '暂无用量记录', unavailable: '—',
        openContent: '进入设置内容', usage: '用量与存储', about: '关于与帮助', tasks: '我的审批', requests: '我的申请', notifications: '通知', ai: 'AI 助手接入', loading: '正在加载企业设置…', error: '暂时无法加载企业设置，请检查连接后重试。', restart: '请完全退出并重新启动客户端，以启用统一设置。', unsupported: '平台暂不支持统一设置，请联系管理员更新平台。', retry: '重新连接', signIn: '登录企业账号后可查看', openAccount: '前往账号设置', desktopVersion: `${productName} 版本`, infoError: '无法读取版本信息', update: '检查更新', logs: '查看日志', recovery: '安全模式与插件恢复', localHint: '本机设置仍可正常使用。', actionError: '操作未完成，请重试。',
      },
      en: {
        creatorHint: 'Build plugins, add features or combine tools and prompts to create your own mode.',
        repairHint: 'Troubleshooting guides and reversible repair tools.',
        compatibilityHint: 'Check installed and custom plugins for compatibility after a new release.',
        openFolder: 'Open in file manager', folderFailed: 'Could not open this session’s workspace folder.',
        accountMenu: 'Account menu', enterpriseAccount: 'Enterprise account', signedOut: 'Not signed in', deviceOnly: 'Device only', signInHint: 'Sign in to use enterprise features', identityLoading: 'Loading account…', identityError: 'Account unavailable', settings: 'Settings', accountSettings: 'Account settings', activityProfile: 'Activity profile', brandAppearance: 'Brand theme and accent', themeDark: 'Switch to dark mode', themeLight: 'Switch to light mode', workspaceSubtitle: 'LUOKUI AI Workspace', approvals: 'Messages', approvalsPending: 'Pending approvals', login: 'Sign in', logout: 'Log out', logoutBody: 'You will need to sign in again. Device settings, installed plugins and local data are kept.', logoutFailed: 'Logout did not complete. Try again.', cancel: 'Cancel', again: 'Retry', close: 'Close', loggingOut: 'Logging out…',
        contributionTitle: "This year's contributions", contributionUnit: 'times', metricTotalTokens: 'Total tokens', metricPeakTokens: 'Peak tokens', metricStreak: 'Longest streak', days: '{count} days',
        modeWeek: 'Weekly', modeMonth: 'Monthly', modeYear: 'Yearly', heatmapAria: 'Usage activity heatmap', heatmapTokens: '{count} tokens', heatmapMessages: '{count} messages',
        trendTitle: 'Tokens', trendAria: 'Token trend', today: 'Today',
        generalPreferences: 'Appearance and language', generalInteraction: 'Interaction',
        toolList: 'Authorized tools', toolRefresh: 'Refresh catalog', toolEmpty: 'No tools are available for this account.', toolFailed: 'Could not load the tool catalog. Please retry.',
        phone: 'Connect phone', phoneError: 'Could not open phone pairing. Try again.',
        updateHint: 'Development builds cannot check for updates. Use an installed release build.',
        unlimitedUsage: 'Unlimited', creditsRemaining: 'Credits remaining', creditsUnavailable: 'Credits unavailable',
        activity: 'Usage activity', period: 'Reporting period: {start} — {end}', less: 'Less', more: 'More', totalTokens: 'Total tokens', totalMessages: 'Total messages',
        tokenWan: '{value} ten thousand', tokenYi: '{value} hundred million', numberLocale: 'en-US', modelUsage: 'Model usage', tokens: 'Token usage', messages: 'Messages', storage: 'Personal storage', unlimited: 'Unlimited', storageValue: 'Used {used} / {limit}', breakdown: 'Input {input} tokens · Output {output} tokens', missingUsage: '{count} records are missing token usage', usageError: 'Usage statistics failed to load. Please retry.', storageError: 'Storage failed to load. Please retry.', noUsage: 'No usage recorded', unavailable: '—',
        openContent: 'Enter settings content', usage: 'Usage and storage', about: 'About and help', tasks: 'My approvals', requests: 'My requests', notifications: 'Notifications', ai: 'AI assistant access', loading: 'Loading enterprise settings…', error: 'Enterprise settings could not load. Check the connection and try again.', restart: 'Quit and restart the desktop app to enable unified settings.', unsupported: 'This platform does not support unified settings yet. Ask your administrator to update it.', retry: 'Reconnect', signIn: 'Sign in to view enterprise settings', openAccount: 'Open account settings', desktopVersion: `${productName} version`, infoError: 'Could not read version information', update: 'Check for updates', logs: 'Show logs', recovery: 'Safe Mode and plugin recovery', localHint: 'Device settings remain available.', actionError: 'The action did not complete. Try again.',
      }
    }

    const openAccount = () => window.dispatchEvent(new CustomEvent('dsh-desktop:open-settings-section', { detail: { id: ENTERPRISE_SECTION_ID } }))

    const DTT_SETTINGS_PAGES = new Set(['general', 'profile', 'appearance', 'tools', 'storage'])
    const DTT_SETTINGS_SECTION_PAGES = {
      'general': 'general',
      'appearance': 'appearance',
      'profile': 'profile',
      'tools': 'tools',
      'storage': 'storage',
      [ENTERPRISE_SECTION_ID]: 'profile',
      'desktop-usage': 'profile',
      'desktop-ai-access': 'tools',
      'desktop-about': 'general',
      'plugins': 'tools',
      'models': 'tools',
      'market': 'general'
    }
    let requestedSettingsPage = 'general'
    let requestedSettingsLegacy = false
    function settingsPageFor(value) {
      if (typeof value !== 'string') return undefined
      if (DTT_SETTINGS_PAGES.has(value)) return value
      return DTT_SETTINGS_SECTION_PAGES[value]
    }

    // Both views use the same host renderer. Web without workspace assets keeps its native controls.
    const settingsModules = new Map()
    function useSettingsModule(name) {
      const [value, setValue] = useState()
      useEffect(() => {
        if (!document.querySelector('link[href="/desktop-workspace/workspace.css"]')) return
        let active = true
        if (!settingsModules.has(name)) {
          const request = import('/desktop-workspace/host-runtime.js').then(runtime => {
            runtime.bindHost(require)
            return name === 'controls'
              ? import('/desktop-workspace/settings-controls.js').then(module => module.settingsControls)
              : name === 'desktop-settings'
                ? import('/desktop-workspace/desktop-settings.js')
                : name === 'desktop-overlays'
                  ? import('/desktop-workspace/desktop-overlays.js')
                  : import('/desktop-workspace/usage-profile.js')
          }).catch(error => {
            settingsModules.delete(name)
            console.warn('[enterprise-settings] Unable to load ' + name, error)
          })
          settingsModules.set(name, request)
        }
        void settingsModules.get(name).then(next => { if (active) setValue(next) })
        return () => { active = false }
      }, [name])
      return value
    }

    const DIALOG_MOTION_MS = 300

    function useDialogPresence(open) {
      const [retained, setRetained] = useState(false)
      const exiting = !open && retained && window.matchMedia?.('(prefers-reduced-motion: no-preference)').matches === true
      React.useLayoutEffect(() => {
        if (open) { setRetained(true); return }
        if (!exiting) { setRetained(false); return }
        const timer = window.setTimeout(() => setRetained(false), DIALOG_MOTION_MS)
        return () => window.clearTimeout(timer)
      }, [open, exiting])
      return { present: open || exiting, exiting }
    }

    async function readDesktopTools(refresh, signal) {
      const path = '/api/enterprise.work-tools'
      if (refresh) await api(path, { operation: 'refresh' }, signal)
      const catalog = await api(path, { operation: 'catalog' }, signal)
      if (!Array.isArray(catalog.tools)) throw new Error('Invalid enterprise tool catalog.')
      return catalog.tools
    }

    function DesktopToolCatalog({ Panel, t }) {
      const { account, error } = useAccountIdentity()
      if (error) return h('p', { role: 'alert' }, t('toolFailed'))
      if (!account) return h('p', { role: 'status' }, t('loading'))
      if (!account.connected) return h('p', { role: 'status' }, t('signIn'))
      return h(Panel, { key: accountIdentity(account), load: readDesktopTools, t })
    }

    function DesktopSettingsControlsLayout({ open, renderFactorySlot, t, useTheme }) {
      const theme = useTheme(state => state)
      const settingsDialog = useSettingsModule('desktop-settings')
      useEffect(() => {
        const publish = value => window.dispatchEvent(new CustomEvent('dsh-desktop:settings-visibility', { detail: { open: value } }))
        publish(open === true)
        return () => publish(false)
      }, [open])
      if (!settingsDialog?.DesktopSettingsDialog) return null
      const onClose = () => window.dispatchEvent(new CustomEvent('dsh-desktop:close-settings'))
      return h(settingsDialog.DesktopSettingsDialog, {
        open: open === true,
        page: requestedSettingsPage,
        theme,
        general: renderFactorySlot('settings.section.view', { id: 'general', close: onClose }),
        tools: h(DesktopToolCatalog, { Panel: settingsDialog.SettingsTools, t }),
        onClose
      })
    }

    function LegacySettingsControlsLayout({ open, render }) {
      const controls = useSettingsModule('controls')
      const { present, exiting } = useDialogPresence(open)
      return present ? render(controls, exiting) : null
    }

    function SettingsControlsLayout({ open, render, renderFactorySlot, t, useTheme }) {
      return requestedSettingsLegacy || typeof renderFactorySlot !== 'function' || typeof useTheme !== 'function'
        ? h(LegacySettingsControlsLayout, { open, render })
        : h(DesktopSettingsControlsLayout, { open, renderFactorySlot, t, useTheme })
    }

    function DesktopOverlaysHost() {
      const overlays = useSettingsModule('desktop-overlays')
      return overlays?.DesktopOverlays ? h(overlays.DesktopOverlays) : null
    }

    function PanelControlsLayout({ render }) {
      return render(useSettingsModule('controls'))
    }

    const NAV_GLYPHS = { 'enterprise-account': IconUserOutlineMedium, 'desktop-usage': IconGaugeOutlineMedium, 'desktop-ai-access': IconApiOutlineMedium, 'desktop-about': IconInfoOutlineMedium }
    function SettingsNavigation({ rows, renderEntry }) {
      // The standalone marketplace installer is separate from the installed
      // plugins panel, and model providers are enterprise-managed in Desktop.
      return rows.filter(row => row.id !== 'market' && row.id !== 'models')
        .map(row => renderEntry(row, NAV_GLYPHS[row.id] ? { icon: NAV_GLYPHS[row.id] } : undefined))
    }

    function SettingsActionsLayout({ items }) {
      return items.filter(item => item.id !== 'open-document')
        .map(item => h(React.Fragment, { key: item.id }, item.render()))
    }

    const GENERAL_ITEM_GROUPS = {
      language: 'generalPreferences',
      appearance: 'generalPreferences',
      'font-size': 'generalPreferences',
      'transcript-view': 'generalPreferences',
      shortcuts: 'generalInteraction',
      'link-opening': 'generalInteraction',
      'composer-enter': 'generalInteraction'
    }
    function GeneralLayout({ items, t }) {
      const groups = new Map()
      for (const item of items) {
        if (item.id === 'current-version') continue
        const label = GENERAL_ITEM_GROUPS[item.id]
        const key = label ?? item.id
        if (!groups.has(key)) groups.set(key, { label, items: [] })
        groups.get(key).items.push(item)
      }
      return h('div', { className: 'dshSettingsGeneral' }, [...groups].map(([key, group]) =>
        h('section', { className: 'dshSettingsGeneralGroup', key },
          group.label && h('h3', { 'data-dsh-settings-card-title': '' }, t(group.label)),
          h('div', { className: 'dshSettingsGeneralCard', 'data-dsh-settings-card': '' }, group.items.map(item =>
            h('div', { className: 'dshSettingsGeneralRow', 'data-dsh-settings-general-item': item.id, key: item.id }, item.render()))))))
    }

    function navigateSections(event, ids, active, select, refs) {
      if (!['ArrowUp', 'ArrowDown', 'Home', 'End'].includes(event.key) || !ids.length) return
      event.preventDefault()
      const index = Math.max(0, ids.indexOf(active))
      const next = ids[event.key === 'Home' ? 0 : event.key === 'End' ? ids.length - 1 : (index + (event.key === 'ArrowUp' ? -1 : 1) + ids.length) % ids.length]
      select(next); refs.current[next]?.focus()
    }

    function RemoteSettings({ section, t, close, focusShell, exiting }) {
      const target = useRef(null)
      const [state, setState] = useState({ phase: 'idle', connected: false })
      const [failed, setFailed] = useState(false)
      const alive = useRef(true)
      useEffect(() => {
        const bridge = window.dshEnterpriseChat
        if (!bridge) return
        alive.current = true
        let disposed = false, revision = 0
        const receive = next => { revision++; if (!disposed) setState(next) }
        const unsubscribe = bridge.subscribe(receive)
        const request = revision
        void bridge.state().then(next => { if (!disposed && request === revision) receive(next) }).catch(() => { if (!disposed && request === revision) setFailed(true) })
        return () => { disposed = true; alive.current = false; unsubscribe() }
      }, [])
      useEffect(() => {
        if (exiting || !state.connected || state.settingsProtocolVersion !== 1 || !target.current) return
        const token = `${section}:${Math.random()}`
        const node = target.current
        const panel = node.closest('[data-dsh-settings-section], .dshApprovalsDialog')
        const publish = () => {
          if (panel?.getAnimations?.().some(animation =>
            animation.animationName === 'dshSettingsEnter' && (animation.playState === 'running' || animation.playState === 'paused')
          )) return
          const rect = node.getBoundingClientRect()
          const clip = node.closest('[data-dsh-settings-content], [data-dsh-approvals-content]')?.getBoundingClientRect() || rect
          const x = Math.max(rect.x, clip.x), y = Math.max(rect.y, clip.y)
          window.dispatchEvent(new CustomEvent('dsh-desktop:settings-surface', { detail: { token, section, element: node, bounds: { x: Math.max(0, x), y: Math.max(0, y), width: Math.max(0, Math.min(rect.right, clip.right) - x), height: Math.max(0, Math.min(rect.bottom, clip.bottom) - y) } } }))
        }
        const resize = new ResizeObserver(publish)
        resize.observe(node)
        const clip = node.closest('[data-dsh-settings-content], [data-dsh-approvals-content]')
        if (clip) resize.observe(clip)
        window.addEventListener('resize', publish)
        window.addEventListener('scroll', publish, true)
        const finishEntrance = event => { if (event.target === panel && event.animationName === 'dshSettingsEnter') publish() }
        panel?.addEventListener('animationend', finishEntrance)
        panel?.addEventListener('animationcancel', finishEntrance)
        publish()
        return () => {
          resize.disconnect(); window.removeEventListener('resize', publish); window.removeEventListener('scroll', publish, true)
          panel?.removeEventListener('animationend', finishEntrance)
          panel?.removeEventListener('animationcancel', finishEntrance)
          window.dispatchEvent(new CustomEvent('dsh-desktop:settings-surface', { detail: { token, close: true } }))
        }
      }, [section, state.connected, state.settingsProtocolVersion, exiting])
      useEffect(() => {
        const requestClose = () => { if (typeof close === 'function') close() }
        const focus = event => {
          if (event.detail?.section !== section || !['previous', 'next'].includes(event.detail.direction)) return
          if (typeof focusShell === 'function') focusShell(event.detail.direction)
        }
        window.addEventListener('dsh-desktop:close-settings', requestClose)
        window.addEventListener('dsh-desktop:settings-focus', focus)
        return () => {
          window.removeEventListener('dsh-desktop:close-settings', requestClose)
          window.removeEventListener('dsh-desktop:settings-focus', focus)
        }
      }, [section, close, focusShell])
      const failure = failed || state.settingsFailure || state.phase === 'error'
      const supported = state.settingsProtocolVersion === 1
      const ready = supported && state.settingsSection === section && state.settingsReady
      return h('div', { ref: target, className: 'dshSettingsRemote', tabIndex: ready ? 0 : -1, role: 'group', 'aria-label': t('openContent'), onFocus: () => { if (ready) void window.dshEnterpriseChat.focusSettings().catch(() => { if (alive.current) setFailed(true) }) }, 'aria-busy': state.connected && supported && !ready && !failure },
        !state.connected ? h('div', { className: 'dshSettingsStatus' },
          h('p', null, t('signIn')), h('p', { className: 'dshSettingsHint' }, t('localHint')),
          h('button', { type: 'button', onClick: openAccount }, t('openAccount')))
          : !supported ? h('div', { className: 'dshSettingsStatus', role: 'status' }, h('p', null, t('restart')))
          : !ready && h('div', { className: 'dshSettingsStatus', role: failure ? 'alert' : 'status' },
            h('p', null, t(state.settingsFailure === 'unsupported' ? 'unsupported' : failure ? 'error' : 'loading')),
            failure && h('button', { type: 'button', onClick: () => { setFailed(false); setState(previous => ({ ...previous, phase: 'loading', settingsFailure: undefined, settingsReady: false })); void window.dshEnterpriseChat.retry().catch(() => { if (alive.current) setFailed(true) }) } }, t('retry'))))
    }

    // Mirrors packages/dsh-desktop-enterprise/desktop/shared/enterprise-usage.ts at the browser boundary; keep both contracts aligned.
    function parseWebUsage(value, storage = false) {
      const object = row => { if (!row || typeof row !== 'object' || Array.isArray(row)) throw new Error('Invalid usage response'); return row }
      if (storage) {
        if (!Array.isArray(value) || value.length > 1000) throw new Error('Invalid storage quota')
        const item = value.map(object).find(row => row.resource_type === 'knowledge_space_file')
        if (!item) return null
        const used = item.user_used, limit = item.effective
        if (typeof used !== 'number' || !Number.isFinite(used) || used < 0 || typeof limit !== 'number' || !Number.isFinite(limit) || (limit < 0 && limit !== -1)) throw new Error('Invalid storage quota')
        return { used, limit }
      }
      const count = number => { if (!Number.isSafeInteger(number) || number < 0) throw new Error('Invalid usage count'); return number }
      const metrics = value => { const row = object(value), token = key => row[key] === null ? null : count(row[key]); return { message_count: count(row.message_count), missing_usage_count: count(row.missing_usage_count), input_tokens: token('input_tokens'), output_tokens: token('output_tokens'), total_tokens: token('total_tokens') } }
      const timestamp = value => { if (typeof value !== 'string' || value.length > 64 || !Number.isFinite(Date.parse(value))) throw new Error('Invalid usage timestamp'); return value }
      const row = object(value)
      if (row.timezone !== 'Asia/Shanghai' || row.granularity !== 'day' || !Array.isArray(row.points) || row.points.length > 366) throw new Error('Invalid daily usage summary')
      const start_at = timestamp(row.start_at), end_at = timestamp(row.end_at)
      if (Date.parse(end_at) < Date.parse(start_at)) throw new Error('Invalid usage range')
      let previous = -Infinity
      const points = row.points.map(value => {
        const point = object(value), start = timestamp(point.start_at), end = timestamp(point.end_at), time = Date.parse(start)
        if (time <= previous || Date.parse(end) <= time || time < Date.parse(start_at) || time > Date.parse(end_at)) throw new Error('Invalid usage bucket')
        previous = time
        return { ...metrics(point), start_at: start, end_at: end }
      })
      return { start_at, end_at, totals: metrics(row.totals), points }
    }

    async function fetchWebUsage(signal) {
      const section = async (path, storage) => {
        try {
          const response = await fetch(path, { credentials: 'same-origin', signal })
          if (!response.ok || response.redirected || !response.body) throw new Error('Usage request failed')
          const reader = response.body.getReader(), chunks = []
          let length = 0
          try {
            while (true) {
              const next = await reader.read()
              if (next.done) break
              length += next.value.byteLength
              if (length > 512 * 1024) throw new Error('Usage response too large')
              chunks.push(next.value)
            }
          } finally { await reader.cancel(); reader.releaseLock() }
          const bytes = new Uint8Array(length)
          let offset = 0
          for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength }
          const envelope = JSON.parse(new TextDecoder().decode(bytes))
          if (!envelope || typeof envelope !== 'object' || Array.isArray(envelope) || envelope.status_code !== 200 || !('data' in envelope)) throw new Error('Invalid usage envelope')
          return { status: 'ready', data: parseWebUsage(envelope.data, storage) }
        } catch (error) {
          if (signal.aborted) throw error
          return { status: 'error' }
        }
      }
      const [summary, storage] = await Promise.all([section('/api/v1/dsh/me/usage-summary', false), section('/api/v1/quota/effective', true)])
      return { summary, storage }
    }

    const USAGE_DAY_MS = 24 * 60 * 60 * 1000
    const USAGE_SHANGHAI_OFFSET_MS = 8 * 60 * 60 * 1000
    const USAGE_MODE_COLUMNS = { week: 1, month: 6, year: 38 }

    function usageDateKey(input) {
      const time = typeof input === 'number' ? input : Date.parse(input)
      return new Date(time + USAGE_SHANGHAI_OFFSET_MS).toISOString().slice(0, 10)
    }
    function usageShanghaiMidnight(time) {
      return Math.floor((time + USAGE_SHANGHAI_OFFSET_MS) / USAGE_DAY_MS) * USAGE_DAY_MS - USAGE_SHANGHAI_OFFSET_MS
    }
    function usageWeekdayIndex(time) {
      return (new Date(time + USAGE_SHANGHAI_OFFSET_MS).getUTCDay() + 6) % 7
    }
    function usageLevel(value, maximum) {
      if (value == null || !Number.isFinite(value) || value <= 0 || maximum <= 0) return 0
      return Math.min(5, Math.max(1, Math.ceil((value / maximum) * 5)))
    }
    /** Rolling windows: week 7 days, month 42 days, year 266 days. Mode names are density labels only. */
    function buildHeatmapLayout(points, mode, metric = 'tokens', now = Date.now()) {
      const columns = USAGE_MODE_COLUMNS[mode] || USAGE_MODE_COLUMNS.year
      const end = usageShanghaiMidnight(Math.min(now, Date.parse(points.at(-1)?.end_at ?? '') || now)) + USAGE_DAY_MS
      const start = end - columns * 7 * USAGE_DAY_MS
      const byDate = new Map()
      for (const point of points) byDate.set(usageDateKey(point.start_at), point)
      const valueOf = point => point ? (metric === 'tokens' ? point.total_tokens : point.message_count) : null
      const maximum = Math.max(0, ...Array.from(byDate.values()).map(point => valueOf(point) ?? 0))
      const cells = []
      for (let index = 0; index < columns * 7; index++) {
        const time = start + index * USAGE_DAY_MS
        const date = usageDateKey(time)
        const point = byDate.get(date)
        const future = time > now
        cells.push({ key: date, date, row: usageWeekdayIndex(time), column: Math.floor(index / 7), level: future ? 0 : usageLevel(valueOf(point), maximum), point, state: future ? 'future' : point ? 'observed' : 'outside' })
      }
      return { mode, rows: 7, columns, cells }
    }
    function sumCurrentYearMessages(points, now = Date.now()) {
      const year = new Date(now + USAGE_SHANGHAI_OFFSET_MS).getUTCFullYear()
      const current = points.filter(point => new Date(Date.parse(point.start_at) + USAGE_SHANGHAI_OFFSET_MS).getUTCFullYear() === year)
      return current.length ? current.reduce((total, point) => total + point.message_count, 0) : null
    }
    function peakTokens(points) {
      const values = points.map(point => point.total_tokens).filter(value => value != null)
      return values.length ? Math.max(...values) : null
    }
    function longestMessageStreak(points) {
      if (!points.length) return null
      const dates = [...new Set(points.filter(point => point.message_count > 0).map(point => usageDateKey(point.start_at)))]
        .sort()
        .map(date => Date.parse(`${date}T00:00:00+08:00`))
      let longest = 0, current = 0, previous = null
      for (const date of dates) {
        current = previous != null && date - previous === USAGE_DAY_MS ? current + 1 : 1
        longest = Math.max(longest, current)
        previous = date
      }
      return longest
    }
    function tokenDeltaPercent(points) {
      const usable = points.filter(point => point.total_tokens != null).map(point => ({ date: usageDateKey(point.start_at), value: point.total_tokens }))
      if (usable.length < 2) return null
      const end = Date.parse(`${usable.at(-1).date}T00:00:00+08:00`)
      const current = usable.filter(point => Date.parse(`${point.date}T00:00:00+08:00`) > end - 30 * USAGE_DAY_MS)
      const previous = usable.filter(point => {
        const time = Date.parse(`${point.date}T00:00:00+08:00`)
        return time > end - 60 * USAGE_DAY_MS && time <= end - 30 * USAGE_DAY_MS
      })
      if (new Set(current.map(point => point.date)).size !== 30 || new Set(previous.map(point => point.date)).size !== 30) return null
      const currentTotal = current.reduce((sum, point) => sum + point.value, 0)
      const previousTotal = previous.reduce((sum, point) => sum + point.value, 0)
      return previousTotal > 0 ? ((currentTotal - previousTotal) / previousTotal) * 100 : null
    }
    function formatDeltaPercent(value) {
      if (value == null || !Number.isFinite(value)) return null
      const rounded = Math.round(value * 10) / 10
      return `${rounded >= 0 ? '+' : ''}${rounded}%`
    }
    function usageInitials(name) {
      const source = String(name || '').trim() || '—'
      return source.slice(0, 2).toUpperCase()
    }
    function formatTokenAmount(value, locale, t) {
      if (value == null) return { compact: t('unavailable'), exact: null }
      const exact = new Intl.NumberFormat(locale, { maximumFractionDigits: 0 }).format(value)
      if (locale.startsWith('zh')) {
        const levels = [[1_000_000_000_000, 1_000_000_000_000, '万亿'], [100_000_000_000, 100_000_000_000, '千亿'], [100_000_000, 100_000_000, '亿'], [10_000, 10_000, '万']]
        const level = levels.find(([threshold]) => value >= threshold)
        if (!level) return { compact: exact, exact }
        const scaled = value / level[1]
        const number = new Intl.NumberFormat(locale, { maximumFractionDigits: 2 }).format(scaled)
        return { compact: `${number}${level[2]}`, exact }
      }
      const compact = value < 1000 ? exact : new Intl.NumberFormat(locale, { notation: 'compact', maximumFractionDigits: 2 }).format(value)
      return { compact, exact }
    }
    function usageDateLabel(input, locale) {
      const time = typeof input === 'number' ? input : Date.parse(input)
      return new Intl.DateTimeFormat(locale, { month: 'short', day: 'numeric', timeZone: 'UTC' }).format(time + USAGE_SHANGHAI_OFFSET_MS)
    }
    function usageTrendPoints(points, locale) {
      const series = []
      let previousEnd
      for (const point of points) {
        const start = Date.parse(point.start_at)
        if (previousEnd != null && start > previousEnd) {
          series.push({ label: usageDateLabel(previousEnd, locale), value: null })
        }
        series.push({ label: usageDateLabel(start, locale), value: point.total_tokens })
        previousEnd = Date.parse(point.end_at)
      }
      return series
    }
    function usageTrendBounds(data, points, locale, todayLabel) {
      const start = points[0]?.start_at ?? data?.start_at
      const end = points.at(-1)?.start_at ?? data?.end_at
      const endIsToday = end && usageDateKey(end) === usageDateKey(Date.now())
      return {
        startLabel: start ? usageDateLabel(start, locale) : '',
        endLabel: !end ? '' : endIsToday ? todayLabel : usageDateLabel(end, locale)
      }
    }

    function UsageActivity({ layout, mode, onMode, metric, onMetric, t, breakdown, labelFor, controls, profileComponents, hasTokens }) {
      const scroll = useRef(null)
      useEffect(() => {
        const node = scroll.current
        if (node) node.scrollLeft = node.scrollWidth - node.clientWidth
      }, [layout.mode, layout.columns, metric])
      const modeLabels = { week: t('modeWeek'), month: t('modeMonth'), year: t('modeYear') }
      const metricLabels = { tokens: t('tokens'), messages: t('messages') }
      const Button = controls?.Button ?? 'button'
      const Grid = profileComponents?.ContributionGridSurface ?? 'div'
      const cellStyle = (row, column, tier, motion) => profileComponents?.contributionCellPresentation(row, column, tier, motion)
        ?? { className: 'dshUsageCell', 'data-level': tier }
      const renderChoices = (labels, selected, onChange) => Object.entries(labels).map(([key, label]) =>
        h(Button, {
          key, type: 'button', 'aria-pressed': selected === key, onClick: () => onChange(key),
          ...(controls?.Button ? { size: 'xs', variant: selected === key ? 'secondary' : 'ghost' } : {})
        }, label))
      const empty = !layout.cells.some(cell => cell.point && (cell.point.message_count > 0 || (cell.point.total_tokens ?? 0) > 0))
      return h('section', { className: 'dshUsageActivity', 'data-usage-activity': layout.mode },
        h('header', { className: 'dshUsageActivityHeader' },
          h('h3', null, t('activity')),
          h('div', { className: 'dshUsageSwitches' },
            hasTokens && h('div', { className: 'dshUsageMetricSwitch', role: 'group' },
              ...renderChoices(metricLabels, metric, onMetric)),
            h('div', { className: 'dshUsageModeSwitch', role: 'group', 'aria-label': t('heatmapAria') },
              ...renderChoices(modeLabels, mode, onMode)))),
        h('div', { className: 'dshUsageHeatmapScroll', ref: scroll },
          h(Grid, { className: `dshUsageHeatmap${profileComponents ? ' dshUsageBoardGrid' : ''}`, role: 'list', 'aria-label': t('heatmapAria'), style: { '--dsh-usage-columns': layout.columns } },
            ...layout.cells.map(cell => {
              const label = labelFor(cell)
              return h('div', { key: cell.key, role: 'listitem', style: { gridRow: cell.row + 1, gridColumn: cell.column + 1 } },
                h(Tooltip, { label, side: 'top', portal: true },
                  h('button', {
                    ...cellStyle(cell.row, cell.column, cell.level, true),
                    type: 'button', 'data-state': cell.state, 'data-date': cell.date,
                    tabIndex: cell.state === 'observed' ? 0 : -1, 'aria-label': label
                  })))
            }))),
        empty && h('p', { className: 'dshUsageNote', role: 'status' }, t('noUsage')),
        h('div', { className: 'dshUsageHeatmapFooter' },
          h(Grid, { className: 'dshUsageLegend', 'aria-hidden': 'true' },
            h('span', null, t('less')),
            ...[0, 1, 2, 3, 4, 5].map(level => h('span', { key: level, ...cellStyle(0, level, level, false) })),
            h('span', null, t('more'))),
          breakdown && h('p', { className: 'dshUsageNote', style: { visibility: metric === 'tokens' ? 'visible' : 'hidden' }, 'aria-hidden': metric !== 'tokens' },
            breakdown)))
    }

    function DesktopUsage({ t, data, identity, avatar, profile, controls, credits, creditsLabel, creditsHelp, profileComponents }) {
      const locale = t('numberLocale')
      const [metric, setMetric] = useState('tokens')
      const [mode, setMode] = useState('year')
      const points = Array.isArray(data.points) ? data.points : []
      const { total_tokens: total, input_tokens: input, output_tokens: output, missing_usage_count: missing } = data.totals
      const peak = peakTokens(points)
      const streak = longestMessageStreak(points)
      const count = sumCurrentYearMessages(points)
      const activityMetric = peak == null ? 'messages' : metric
      const layout = buildHeatmapLayout(points, mode, activityMetric)
      const countFormatter = new Intl.NumberFormat(locale)
      const labelFor = cell => {
        const tokens = cell.point?.total_tokens
        return [
          cell.date,
          tokens != null && t('heatmapTokens', { count: countFormatter.format(tokens) }),
          cell.point && t('heatmapMessages', { count: countFormatter.format(cell.point.message_count) })
        ].filter(Boolean).join(' · ')
      }
      const formatTokens = value => formatTokenAmount(value, locale, t).compact
      const breakdown = input != null && output != null ? t('breakdown', { input: formatTokens(input), output: formatTokens(output) }) : null
      const stats = [
        { label: creditsLabel, value: credits, title: creditsHelp },
        total != null && { label: t('metricTotalTokens'), value: formatTokens(total), title: countFormatter.format(total) },
        peak != null && { label: t('metricPeakTokens'), value: formatTokens(peak), title: countFormatter.format(peak) },
        streak != null && { label: t('metricStreak'), value: t('days', { count: streak }) }
      ].filter(Boolean)
      const name = identity?.display_name || identity?.username || identity?.id || t('unavailable')
      const Identity = profileComponents.AiProfileCard
      const Trend = profileComponents?.TokensChartCard
      const trend = peak != null && Trend && h('div', { 'data-usage-trend': '' }, h(Trend, {
        title: t('trendTitle'), chartLabel: t('trendAria'), series: usageTrendPoints(points, locale),
        total: total ?? null, change: formatDeltaPercent(tokenDeltaPercent(points)),
        formatValue: formatTokens, ...usageTrendBounds(data, points, locale, t('today'))
      }))
      return h('div', { className: 'dshUsageColumn dshSettingsControl' },
        h(Identity, {
          name, initials: usageInitials(name), avatar,
          department: profile?.department_name?.trim().replace(/^@/, ''),
          contribution: count == null ? undefined : { label: t('contributionTitle'), count, unit: t('contributionUnit'), locale },
          stats
        }, points.length > 0 && h(UsageActivity, {
          layout, mode, onMode: setMode, metric: activityMetric, onMetric: setMetric,
          t, breakdown, labelFor, controls, profileComponents, hasTokens: peak != null
        })),
        !points.length && total == null && h('p', { className: 'dshUsageNote', role: 'status' }, t('noUsage')),
        trend,
        missing > 0 && h('p', { className: 'dshUsageNote dshUsageWarning', role: 'status' }, t('missingUsage', { count: missing })))
    }

    function Usage({ t, credits, creditsLabel, creditsHelp, models, identity, userLabel, avatar: initialAvatar, controls, usageIdentity, imageAttempt, imageFailed }) {
      const profile = useDisplayProfile(usageIdentity)
      const avatar = accountAvatar(identity, profile) ?? initialAvatar
      const profileComponents = useSettingsModule('profile')
      const [state, setState] = useState({ phase: 'loading' })
      const [metric, setMetric] = useState('tokens')
      const [attempt, setAttempt] = useState(0)
      const id = React.useId()
      useEffect(() => {
        let disposed = false, revision = 0, identity, phase, pending = false
        const bridge = window.dshEnterpriseChat
        const receive = (next, requested = false) => {
          if (!bridge?.usage) { setState({ phase: 'unsupported', identity: usageIdentity }); return }
          const key = `${next.epoch}:${next.connected}`
          const changed = key !== identity
          const ready = next.phase === 'ready' && phase !== 'ready'
          identity = key
          phase = next.phase
          if (changed) { revision++; pending = false }
          if (!next.connected) { setState({ phase: 'signedOut', identity: usageIdentity }); return }
          if (next.phase === 'error' && !requested) { setState({ phase: 'error', identity: usageIdentity }); return }
          if (pending || (!changed && !ready && !requested)) return
          const request = ++revision
          pending = true
          setState({ phase: 'loading', identity: usageIdentity })
          void bridge.usage().then(data => {
            if (!disposed && request === revision) { pending = false; setState({ phase: 'ready', identity: usageIdentity, data }) }
          }).catch(() => {
            if (!disposed && request === revision) { pending = false; setState({ phase: 'error', identity: usageIdentity }) }
          })
        }
        const unsubscribe = bridge?.subscribe(next => { if (!disposed) receive(next) })
        const initial = revision
        const controller = !bridge ? new AbortController() : null
        let timer
        if (!bridge) {
          let timedOut = false
          setState({ phase: 'loading', identity: usageIdentity })
          timer = window.setTimeout(() => { timedOut = true; controller.abort(); if (!disposed) setState({ phase: 'error', identity: usageIdentity }) }, 15_000)
          void fetchWebUsage(controller.signal).then(data => { if (!disposed && !timedOut) setState({ phase: 'ready', identity: usageIdentity, data }) }).catch(() => { if (!disposed && !timedOut) setState({ phase: 'error', identity: usageIdentity }) }).finally(() => window.clearTimeout(timer))
        } else if (bridge.usage) void bridge.state().then(next => { if (!disposed && initial === revision) receive(next, true) }).catch(() => { if (!disposed && initial === revision) setState({ phase: 'error', identity: usageIdentity }) })
        else setState({ phase: 'unsupported', identity: usageIdentity })
        return () => { disposed = true; revision++; window.clearTimeout(timer); controller?.abort(); unsubscribe?.() }
      }, [attempt, usageIdentity])
      const locale = t('numberLocale')
      const amount = value => value == null ? t('unavailable') : new Intl.NumberFormat(locale, { notation: 'compact', maximumFractionDigits: 2 }).format(value)
      const tokenAmount = value => {
        if (value == null) return t('unavailable')
        if (locale.startsWith('zh')) {
          const hundredMillion = value >= 100_000_000
          return t(hundredMillion ? 'tokenYi' : 'tokenWan', { value: (value / (hundredMillion ? 100_000_000 : 10_000)).toFixed(1) })
        }
        return new Intl.NumberFormat(locale, { notation: 'compact', minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(value)
      }
      const size = (value, unit) => `${Number((unit === 'MB' ? value * 1024 : value).toFixed(2))} ${unit}`
      // Hide the prior account immediately, before the replacement effect runs.
      const current = state.identity !== usageIdentity ? { phase: 'loading' } : state
      const data = current.data?.summary.status === 'ready' ? current.data.summary.data : null
      const storage = current.data?.storage
      const quota = storage?.status === 'ready' ? storage.data : null
      const unit = (quota?.limit === -1 ? quota.used : quota?.limit) < 1 ? 'MB' : 'GB'
      const failure = key => h('div', { className: 'dshSettingsStatus', role: 'alert' }, h('p', null, t(key)), h('button', { type: 'button', onClick: () => setAttempt(value => value + 1) }, t('again')))
      let content
      if (current.phase === 'signedOut') content = h('div', { className: 'dshSettingsStatus' }, h('p', null, t('signIn')), h('button', { type: 'button', onClick: openAccount }, t('openAccount')))
      else if (current.phase !== 'ready') content = h('div', { className: 'dshSettingsStatus', role: current.phase === 'error' ? 'alert' : 'status' }, h('p', null, t(current.phase === 'unsupported' ? 'restart' : current.phase === 'error' ? 'usageError' : 'loading')), current.phase === 'error' && h('button', { type: 'button', onClick: () => setAttempt(value => value + 1) }, t('again')))
      else if (!data) content = failure('usageError')
      else if (profileComponents?.AiProfileCard) {
        content = h(DesktopUsage, { t, data, identity, avatar, profile, controls, credits, creditsLabel, creditsHelp, profileComponents })
      }
      else {
        const value = point => metric === 'tokens' ? point.total_tokens : point.message_count
        const max = Math.max(1, ...data.points.map(point => value(point) || 0))
        const first = data.points[0]
        const offset = first ? new Date(`${first.start_at.slice(0, 10)}T00:00:00Z`).getUTCDay() : 0
        const months = []
        let previousMonth
        data.points.forEach((point, index) => {
          const date = point.start_at.slice(0, 10), month = date.slice(0, 7)
          if (month !== previousMonth) {
            months.push({ date: new Date(`${date}T00:00:00Z`), column: Math.floor((index + offset) / 7) + 1 })
            previousMonth = month
          }
        })
        const visibleMonths = months.filter((month, index) => !months[index + 1] || months[index + 1].column - month.column >= 3)
        const columns = Math.max(1, Math.ceil((data.points.length + offset) / 7))
        content = h(React.Fragment, null,
          identity && h('div', { className: 'dshAccountMenuIdentity', 'data-usage-identity': '' },
            h(AccountAvatar, { key: usageIdentity, signedIn: true, nickname: identity.username || identity.display_name,
              src: avatar, attempt: imageAttempt, onImageError: imageFailed }),
            h('div', null,
              h('strong', { 'data-usage-display-name': '' }, userLabel),
              identity.external_id && h('small', null, identity.external_id))),
          h('dl', { className: 'dshUsageOverview' },
            ...[[creditsLabel, credits, creditsHelp], [t('totalTokens'), tokenAmount(data.totals.total_tokens)], [t('totalMessages'), amount(data.totals.message_count)]].map(([label, count, help], index) => h('div', { key: index, title: help }, h('dt', null, label), h('dd', null, count ?? t('unavailable'))))),
          first && h('p', { className: 'dshSettingsHint dshUsagePeriod' }, t('period', { start: first.start_at.slice(0, 10), end: data.points[data.points.length - 1].start_at.slice(0, 10) })),
          h('section', { className: 'dshUsageModel' },
            h('header', { className: 'dshUsageHeader' }, h('h3', null, t('activity')), h(SegmentedControl, { id, value: metric, label: t('modelUsage'), options: [{ value: 'tokens', label: t('tokens') }, { value: 'messages', label: t('messages') }], onChange: setMetric })),
            h('div', { id: `${id}-${metric}-panel`, role: 'tabpanel', 'aria-labelledby': `${id}-${metric}`, tabIndex: 0 },
              h('div', { className: 'dshUsageCalendarScroll' },
                h('div', { className: 'dshUsageMonths', style: { gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }, 'aria-hidden': true }, ...visibleMonths.map(({ date, column }) => h('span', { key: date.toISOString(), style: { gridColumn: `${column} / span ${Math.min(3, columns - column + 1)}`, gridRow: 1 } }, new Intl.DateTimeFormat(locale, { month: 'short', timeZone: 'UTC' }).format(date)))),
                h('div', { className: 'dshUsageGrid', role: 'list', 'aria-label': t(metric), style: { gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` } }, ...data.points.map((point, index) => {
                  const count = value(point)
                  const label = `${point.start_at.slice(0, 10)} · ${t(metric)}: ${metric === 'tokens' ? tokenAmount(count) : count == null ? t('unavailable') : count.toLocaleString(locale)}`
                  return h(Tooltip, { key: point.start_at, label, side: 'top', portal: true },
                    h('div', { role: 'listitem', tabIndex: 0, 'aria-label': label, className: 'dshUsageDay', 'data-level': count == null ? 'unknown' : count === 0 ? 0 : Math.max(1, Math.ceil(count / max * 4)), style: { gridColumn: Math.floor((index + offset) / 7) + 1, gridRow: (index + offset) % 7 + 1 } }))
                }))),
              !data.points.some(point => (value(point) || 0) > 0) && h('p', { className: 'dshSettingsHint' }, t('noUsage')),
              h('div', { className: 'dshUsageFooter' },
                h('p', { className: 'dshSettingsHint', style: { visibility: metric === 'tokens' ? 'visible' : 'hidden' }, 'aria-hidden': metric !== 'tokens' }, t('breakdown', { input: tokenAmount(data.totals.input_tokens), output: tokenAmount(data.totals.output_tokens) })),
                h('div', { className: 'dshUsageLegend', 'aria-hidden': true }, t('less'), ...[0, 1, 2, 3, 4].map(level => h('span', { key: level, className: 'dshUsageDay', 'data-level': level })), t('more'))),
              data.totals.missing_usage_count > 0 && h('p', { role: 'status', className: 'dshSettingsHint' }, t('missingUsage', { count: data.totals.missing_usage_count })))),
        )
      }
      return h('section', { className: 'dshSettingsSection dshUsage', 'aria-busy': current.phase === 'loading' },
        content,
        storage?.status === 'error' ? failure('storageError') : storage?.status === 'ready' && h(React.Fragment, null,
          h('div', { className: 'dshUsageStorage' }, h('span', null, t('storage')), h('span', null, quota ? t('storageValue', { used: size(quota.used, unit), limit: quota.limit === -1 ? t('unlimited') : size(quota.limit, unit) }) : t('unavailable'))),
          quota && quota.limit !== -1 && h('progress', { className: 'dshUsageProgress', value: quota.limit > 0 ? Math.min(1, quota.used / quota.limit) : 1, max: 1, 'aria-label': t('storage') })),
        models && h('div', { className: 'dshUsageColumn dshUsageModels' }, models))
    }

    function AiAccess({ t, close, focusShell, exiting }) { return h('section', { className: 'dshSettingsSection' }, h('h2', null, t('ai')), h(RemoteSettings, { section: 'ai-access', t, close, focusShell, exiting })) }
    const APPROVAL_SECTIONS = [['my-tasks', 'tasks'], ['my-requests', 'requests'], ['notifications', 'notifications']]

    function approvalsIcon(id) {
      if (id === 'my-requests') return h(IconPaperPlaneOutlineMedium, { className: 'dshApprovalsNavIcon', size: 16 })
      if (id === 'notifications') return h(IconAlarmClockOutlineMedium, { className: 'dshApprovalsNavIcon', size: 16 })
      return h(IconChecklistOutlineMedium, { className: 'dshApprovalsNavIcon', size: 16 })
    }

    function ApprovalsPanel({ onClose, t }) {
      const titleId = React.useId()
      const refs = useRef({})
      const closeButton = useRef(null)
      const [section, setSection] = useState('my-tasks')
      const focusShell = useCallback(direction => {
        if (direction === 'previous') refs.current[section]?.focus()
        else if (direction === 'next') closeButton.current?.focus()
      }, [section])
      return h('div', { 'data-dsh-approvals': '', className: 'dshApprovalsPanel' },
        h('nav', { 'data-dsh-approvals-nav': '', className: 'dshApprovalsNav', 'aria-labelledby': titleId },
          h('div', { className: 'dshApprovalsNavTitle', id: titleId }, t('approvals')),
          h('div', { className: 'dshApprovalsNavList', onKeyDown: event => navigateSections(event, APPROVAL_SECTIONS.map(([id]) => id), section, setSection, refs) },
            ...APPROVAL_SECTIONS.map(([id, key]) => h('button', { key: id, ref: node => { refs.current[id] = node }, type: 'button', className: 'dshApprovalsNavCell', 'aria-current': section === id ? 'true' : undefined, 'data-modal-autofocus': section === id ? '' : undefined, onClick: () => setSection(id) },
              approvalsIcon(id), h('span', { className: 'dshApprovalsNavLabel' }, t(key)))))),
        h('div', { className: 'dshApprovalsContent' },
          h('div', { className: 'dshApprovalsHeader' },
            h('h2', { className: 'dshApprovalsTitle' }, t(APPROVAL_SECTIONS.find(([id]) => id === section)[1])),
            h('button', { ref: closeButton, type: 'button', className: 'dshApprovalsClose', 'data-dsh-approvals-close': '', 'aria-label': t('close'), onClick: onClose }, h(IconCloseOutlineRegular, { size: 14 }))),
          h('div', { 'data-dsh-approvals-content': '', className: 'dshApprovalsOptions' }, h(RemoteSettings, { key: section, section, t, close: onClose, focusShell }))))
    }

    function desktopSettingsCapability(name) {
      const owner = [window.dshDesktopEnterprise, window.dshDesktop].find(bridge => typeof bridge?.[name] === 'function')
      return owner ? (...args) => owner[name](...args) : undefined
    }

    function bindDesktopSettingsEvents() {
      const bridge = window.dshDesktopEnterprise
      const close = bridge?.onSettingsClose?.(() => {
        window.dispatchEvent(new CustomEvent('dsh-desktop:close-settings'))
      })
      const sections = ['desktop-usage', 'ai-access', 'my-tasks', 'my-requests', 'notifications']
      const focus = bridge?.onSettingsFocus?.(value => {
        if (!value || !sections.includes(value.section) || !['previous', 'next'].includes(value.direction)) return
        window.dispatchEvent(new CustomEvent('dsh-desktop:settings-focus', { detail: { section: value.section, direction: value.direction } }))
      })
      return () => { close?.(); focus?.() }
    }

    function About({ t, controls }) {
      const Button = controls?.Button ?? 'button'
      const settingsInfo = desktopSettingsCapability('settingsInfo')
      const settingsAction = desktopSettingsCapability('settingsAction')
      const [info, setInfo] = useState()
      const [development, setDevelopment] = useState(false)
      const alive = useRef(true)
      const [error, setError] = useState('')
      const [busy, setBusy] = useState(false)
      useEffect(() => {
        let disposed = false
        alive.current = true
        if (settingsInfo) void Promise.resolve().then(() => settingsInfo()).then(value => { if (!disposed) { setInfo(value?.desktopVersion?.trim() || ''); setDevelopment(value?.packaged === false) } }).catch(() => { if (!disposed) setInfo('') })
        return () => { disposed = true; alive.current = false }
      }, [])
      const run = async action => {
        setBusy(true); setError('')
        try { await settingsAction(action) }
        catch { if (alive.current) setError('actionError') }
        finally { if (alive.current) setBusy(false) }
      }
      return h('section', { className: 'dshSettingsSection' },
        h('h2', null, t('about')),
        settingsInfo && h('dl', { className: 'dshSettingsVersions' },
          h('dt', null, t('desktopVersion')),
          h('dd', null, info || (info === undefined ? '—' : t('infoError')))),
        settingsAction && h('div', { className: 'dshSettingsButtons' },
          ...[['check-for-updates', 'update'], ['show-harness-log', 'logs'], ['safe-mode', 'recovery']].map(([action, label]) => h(Button, { key: action, type: 'button', disabled: busy, onClick: () => run(action) }, t(label)))),
        settingsAction && development && h('p', { className: 'dshSettingsHint' }, t('updateHint')),
        error && h('p', { role: 'alert' }, t(error)))
    }

    // The host only accepts these reasons; 'window-focus' and 'profile-update' stay native.
    const PROFILE_REFRESH_REASONS = ['account', 'foreground', 'image']
    // Web has no EnterpriseProfileState throttle. Keep the same 60s account floor here.
    const ACCOUNT_REFRESH_MS = 60_000

    async function accountRequest(operation, signal) {
      const reason = PROFILE_REFRESH_REASONS.includes(operation) ? operation : undefined
      const path = operation === 'logout'
        ? '/api/enterprise.logout'
        : reason ? '/api/enterprise.profile.refresh' : '/api/enterprise.state'
      const body = operation === 'logout' ? '{}' : reason ? JSON.stringify({ reason }) : undefined
      const response = await fetch(path, { credentials: 'same-origin', signal, ...(body === undefined ? {} : { method: 'POST', headers: { 'content-type': 'application/json' }, body }) })
      const result = await response.json()
      if (!response.ok || !result || typeof result !== 'object' || typeof result.connected !== 'boolean' || result.ok === false || (operation === 'logout' && result.connected)) throw new Error('Enterprise account request failed')
      return result
    }

    function useAccountIdentity() {
      const [account, setAccount] = useState()
      const [error, setError] = useState(false)
      const [busy, setBusy] = useState(false)
      const [imageAttempt, setImageAttempt] = useState(0)
      const lifetime = useRef({ alive: true, revision: 0, request: undefined, failure: null })
      const refresh = useCallback(async (reason) => {
        const current = lifetime.current
        // Signed avatar URLs change on every profile read. An image failure must not
        // remount immediately, or a new signature retries the broken image in a loop.
        if (reason === 'account' && current.accountRefreshAt !== undefined && Date.now() - current.accountRefreshAt < ACCOUNT_REFRESH_MS) return
        current.request?.abort()
        const request = new AbortController(), revision = ++current.revision
        current.request = request
        try {
          const next = await accountRequest(reason ?? 'state', request.signal)
          if (!current.alive || revision !== current.revision) return
          const identity = accountIdentity(next)
          const changed = current.identity !== identity
          if (changed) current.accountRefreshAt = undefined
          const fresh = changed || current.avatar !== accountAvatar(next.user)
          const retryImage = reason === 'account' || reason === 'foreground'
          if (next.connected === true) {
            current.identity = identity
            current.avatar = accountAvatar(next.user)
            if (reason === 'account') current.accountRefreshAt = Date.now()
            if (changed || (retryImage && (fresh || current.failure))) { current.failure = null; setImageAttempt(value => value + 1) }
          } else {
            current.identity = undefined
            current.avatar = undefined
            current.failure = null
            current.accountRefreshAt = undefined
            if (fresh) setImageAttempt(value => value + 1)
          }
          setAccount(next); setError(false)
          if (retryImage && fresh) window.dispatchEvent(new CustomEvent(ACCOUNT_CHANGED_EVENT, { detail: { source: current, retryImage: true } }))
        } catch (cause) {
          if (!current.alive || revision !== current.revision || request.signal.aborted) return
          // Profile freshness is best effort; the caller decides whether to fall back to a local read.
          if (reason) throw cause
          setError(true)
        }
      }, [])
      useEffect(() => {
        const current = lifetime.current
        current.alive = true
        const changed = event => {
          if (event.detail?.source === current || event.detail?.actionStarted) return
          if (event.detail?.retryImage) { current.failure = null; setImageAttempt(value => value + 1) }
          void refresh()
        }
        const unsubscribeProfile = window.dshEnterpriseChat?.onProfileChanged?.(() => { void refresh() })
        let identity
        const unsubscribe = window.dshEnterpriseChat?.subscribe(next => {
          const key = `${next.epoch}:${next.connected}:${next.accountRevision}`
          if (key === identity) return
          identity = key
          if (!next.connected) setAccount({ connected: false })
          void refresh()
        })
        window.addEventListener(ACCOUNT_CHANGED_EVENT, changed)
        refresh('account').catch(() => {
          // Display metadata is optional; a local read keeps the account usable offline.
          if (current.alive) void refresh()
        })
        return () => {
          current.alive = false; current.revision++; current.request?.abort(); current.action?.abort()
          unsubscribeProfile?.(); unsubscribe?.(); window.removeEventListener(ACCOUNT_CHANGED_EVENT, changed)
        }
      }, [refresh])
      const logout = async () => {
        const current = lifetime.current
        current.request?.abort(); current.revision++
        const request = new AbortController()
        current.action = request
        setBusy(true)
        try {
          const next = await accountRequest('logout', request.signal)
          if (current.alive) {
            current.identity = undefined
            current.avatar = undefined
            current.failure = null
            current.accountRefreshAt = undefined
            setAccount(next); setError(false)
            window.dispatchEvent(new CustomEvent(ACCOUNT_CHANGED_EVENT, { detail: { source: current } }))
          }
        } finally { if (current.alive) setBusy(false) }
      }
      const imageFailed = src => {
        const current = lifetime.current
        if (current.failure?.src === src && Date.now() - current.failure.at < 60_000) return
        current.failure = { src, at: Date.now() }
        // Keep the letter. account/foreground applies whatever URL this read stored.
        void refresh('image').catch(() => {})
      }
      return { account, error, busy, refresh, logout, imageFailed, imageAttempt }
    }

    function ApprovalsDialog({ open, onClose, t }) {
      useEffect(() => {
        window.dispatchEvent(new CustomEvent('dsh-desktop:approvals-visibility', { detail: { open } }))
        return () => window.dispatchEvent(new CustomEvent('dsh-desktop:approvals-visibility', { detail: { open: false } }))
      }, [open])
      return h(Modal, { open, onClose, title: t('approvals'), headless: true, className: 'dshApprovalsDialog' },
        open && h(ApprovalsPanel, { onClose, t }))
    }

    function AccountAvatar({ signedIn, nickname, src, fallback, attempt, onImageError }) {
      const [failed, setFailed] = useState(false)
      // A newly signed URL alone must not cause another image-error refresh.
      const imagePath = src?.split(/[?#]/, 1)[0]
      const [fallbackFailed, setFallbackFailed] = useState(null)
      useEffect(() => { setFailed(false); setFallbackFailed(null) }, [attempt, imagePath])
      const showFallback = failed && fallback && fallback !== src && fallback !== fallbackFailed
      const showImage = (Boolean(src) && !failed) || showFallback
      const url = showFallback ? fallback : src
      const initial = (Array.from(nickname?.trim() ?? '')[0] ?? '?').toUpperCase()
      return h('span', { className: 'dshAccountAvatar', 'data-avatar-variant': showImage ? 'image' : signedIn ? 'initial' : 'signed-out', 'aria-hidden': 'true' }, showImage
        ? h('img', { key: `${url}:${attempt}`, src: url, alt: '', referrerPolicy: 'no-referrer',
          style: { width: '100%', height: '100%', objectFit: 'cover', borderRadius: 'inherit' },
          onError: () => {
            if (showFallback) { setFallbackFailed(url); return }
            setFailed(true)
            onImageError?.(src)
          } })
        : signedIn ? initial : h('svg', { width: 18, height: 18, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.5 }, h('circle', { cx: 12, cy: 8, r: 4 }), h('path', { d: 'M4 22v-2a8 8 0 0 1 16 0v2' })))
    }

    function AccountMenuIcon({ kind }) {
      const frame = { width: 18, height: 18, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.5, 'aria-hidden': 'true' }
      if (kind === 'phone') return h('svg', frame, h('rect', { x: 6, y: 2, width: 12, height: 20, rx: 2 }), h('path', { d: 'M10 5h4M11 19h2' }))
      if (kind === 'account') return h('svg', frame, h('circle', { cx: 12, cy: 8, r: 3.5 }), h('path', { d: 'M5 21a7 7 0 0 1 14 0' }))
      if (kind === 'palette') return h('svg', frame, h('path', { d: 'M12 3a9 9 0 0 0 0 18h1.4a2.1 2.1 0 0 0 1.5-3.5 2 2 0 0 1 1.5-3.3H18a3 3 0 0 0 3-3.2A9 9 0 0 0 12 3Z' }), h('circle', { cx: 7.5, cy: 11, r: 1, fill: 'currentColor', stroke: 'none' }), h('circle', { cx: 10, cy: 7.5, r: 1, fill: 'currentColor', stroke: 'none' }), h('circle', { cx: 14.5, cy: 7.5, r: 1, fill: 'currentColor', stroke: 'none' }))
      if (kind === 'theme') return h('svg', frame, h('circle', { cx: 12, cy: 12, r: 5 }), h('path', { d: 'M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6 7 7M17 17l1.4 1.4M18.4 5.6 17 7M7 17l-1.4 1.4' }))
      return h('svg', frame, h('path', { d: kind === 'login' ? 'M15 4h4a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-4M10 8l4 4-4 4M3 12h11' : 'M9 4H5a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h4M13 7l5 5-5 5M8 12h13' }))
    }

    function RailBellIcon() {
      return h('svg', { width: 19, height: 19, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.6, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': 'true' },
        h('path', { d: 'M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9' }), h('path', { d: 'M10 21h4' }))
    }

    function RailGearIcon() {
      return h('svg', { width: 19, height: 19, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.6, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': 'true' },
        h('circle', { cx: 12, cy: 12, r: 3 }), h('path', { d: 'M19.4 15a1.7 1.7 0 0 0 .34 1.87l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.7 1.7 0 0 0-1.87-.34 1.7 1.7 0 0 0-1.03 1.56V21a2 2 0 1 1-4 0v-.09A1.7 1.7 0 0 0 9 19.35a1.7 1.7 0 0 0-1.87.34l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.7 1.7 0 0 0 4.64 15a1.7 1.7 0 0 0-1.56-1.03H3a2 2 0 1 1 0-4h.09A1.7 1.7 0 0 0 4.65 9a1.7 1.7 0 0 0-.34-1.87l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.7 1.7 0 0 0 9 4.64a1.7 1.7 0 0 0 1.03-1.56V3a2 2 0 1 1 4 0v.09A1.7 1.7 0 0 0 15 4.65a1.7 1.7 0 0 0 1.87-.34l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.7 1.7 0 0 0 19.36 9c.13.6.64 1.03 1.56 1.03H21a2 2 0 1 1 0 4h-.09A1.7 1.7 0 0 0 19.4 15Z' }))
    }

    function AccountBadge({ count }) {
      return h('span', { className: 'dshAccountBadge' }, count > 99 ? '99+' : String(count))
    }

    function useApprovalsPending() {
      const [pending, setPending] = useState(0)
      useEffect(() => {
        const bridge = window.dshEnterpriseChat
        if (!bridge) return undefined
        let disposed = false
        const read = next => {
          if (disposed) return
          const value = next?.connected ? next.navigation?.approvals?.pending : 0
          setPending(Number.isInteger(value) && value > 0 ? value : 0)
        }
        const unsubscribe = bridge.subscribe(read)
        void bridge.state().then(read).catch(() => {})
        return () => { disposed = true; unsubscribe() }
      }, [])
      return pending
    }

    function LogoutDialog({ open, busy, failed, onCancel, onConfirm, t }) {
      useEffect(() => {
        if (!open) return undefined
        const publish = value => window.dispatchEvent(new CustomEvent('dsh-desktop:account-dialog-visibility', { detail: { open: value } }))
        publish(true)
        return () => publish(false)
      }, [open])
      return h(Modal, {
        open, title: t('logout'), closeLabel: t('close'), description: t('logoutBody'), className: 'dshAccountDialog',
        onClose: () => { if (!busy) onCancel() },
        footer: h('div', { className: 'dshAccountDialogActions' },
          h('button', { type: 'button', 'data-modal-autofocus': '', disabled: busy, onClick: onCancel }, t('cancel')),
          h('button', { type: 'button', className: 'dshAccountDialogDanger', 'data-dsh-logout-confirm': '', disabled: busy, onClick: onConfirm }, t(busy ? 'loggingOut' : 'logout')))
      }, failed && h('p', { className: 'dshAccountDialogError', role: 'alert' }, t('logoutFailed')))
    }

    function readWorkspaceAccountSlot() {
      const seat = document.querySelector('[data-workspace-account-slot]')
      return seat && { seat, wide: seat.dataset.workspaceAccountSlot === 'expanded' }
    }

    function useWorkspaceAccountSlot() {
      const [workspace, setWorkspace] = useState(readWorkspaceAccountSlot)
      React.useLayoutEffect(() => {
        const sync = () => {
          const next = readWorkspaceAccountSlot()
          setWorkspace(previous => previous?.seat === next?.seat && previous?.wide === next?.wide ? previous : next)
        }
        const event = 'luokui:workspace-account-slot-ready'
        document.addEventListener(event, sync)
        sync()
        return () => document.removeEventListener(event, sync)
      }, [])
      return workspace
    }

    function SidebarAccountLauncher(props) {
      const workspace = useWorkspaceAccountSlot()
      return workspace ? null : h(AccountLauncher, props)
    }

    function WorkspaceAccountLauncher(props) {
      const workspace = useWorkspaceAccountSlot()
      if (!workspace) return null
      return require('react-dom').createPortal(
        h(AccountLauncher, { ...props, wide: workspace.wide, workspace: true }), workspace.seat
      )
    }

    function AccountLauncher({ wide, settingsOpen, openSettings, openSettingsSection, settingsShortcut, t, workspace = false }) {
      const identity = useAccountIdentity()
      const pending = useApprovalsPending()
      const [menuOpen, setMenuOpen] = useState(false)
      const [approvalsOpen, setApprovalsOpen] = useState(false)
      const [logoutOpen, setLogoutOpen] = useState(false)
      const [logoutFailed, setLogoutFailed] = useState(false)
      const alive = useRef(true)
      const trigger = useRef(null)
      const themeOrigin = useRef(null)
      const closeApprovals = useCallback(() => { setApprovalsOpen(false); trigger.current?.focus() }, [])
      const closeLogout = useCallback(() => { setLogoutOpen(false); setLogoutFailed(false); trigger.current?.focus() }, [])
      useEffect(() => {
        alive.current = true
        return () => { alive.current = false }
      }, [])
      const accountConnected = identity.account?.connected === true
      const openSection = useCallback(id => {
        const page = settingsPageFor(id)
        if (!page) return
        requestedSettingsPage = page
        // The enterprise section owns account identity and storage for both login states.
        requestedSettingsLegacy = page === 'profile' || page === 'storage'
        setMenuOpen(false); setApprovalsOpen(false)
        if (requestedSettingsLegacy && typeof openSettingsSection === 'function') {
          openSettingsSection(ENTERPRISE_SECTION_ID)
        } else if (typeof openSettings === 'function') {
          openSettings()
        } else if (typeof openSettingsSection === 'function') {
          openSettingsSection(id)
        }
      }, [openSettingsSection, openSettings])
      const [desktopVersion, setDesktopVersion] = useState('')
      const hasBody = () => typeof document !== 'undefined' && document.body && typeof document.body.hasAttribute === 'function'
      const [darkTheme, setDarkTheme] = useState(() => hasBody() && document.body.hasAttribute('data-ds-dark-theme'))
      const [noticeCount, setNoticeCount] = useState(0)
      useEffect(() => {
        let disposed = false
        const info = window.dshDesktopEnterprise?.settingsInfo ?? window.dshDesktop?.settingsInfo
        void Promise.resolve(info?.()).then(value => {
          if (!disposed && value && typeof value.desktopVersion === 'string') setDesktopVersion(value.desktopVersion.trim())
        }).catch(() => {})
        return () => { disposed = true }
      }, [])
      useEffect(() => {
        if (!hasBody()) return undefined
        const sync = () => setDarkTheme(document.body.hasAttribute('data-ds-dark-theme'))
        if (typeof MutationObserver !== 'function') { sync(); return undefined }
        const observer = new MutationObserver(sync)
        observer.observe(document.body, { attributes: true, attributeFilter: ['data-ds-dark-theme'] })
        sync()
        return () => observer.disconnect()
      }, [])
      useEffect(() => {
        const api = window.dshEnterpriseChat
        if (!accountConnected || !api?.notifications) { setNoticeCount(0); return undefined }
        let disposed = false
        const rows = value => Array.isArray(value) ? value : Array.isArray(value?.data) ? value.data : []
        const read = () => {
          void api.notifications().then(data => {
            if (disposed || !data || typeof data !== 'object') return
            const unread = rows(data.messages).filter(item => item?.is_read !== true).length +
              rows(data.tasks).filter(item => item?.status === 'pending').length +
              rows(data.requests).filter(item => ['pending', 'exception', 'execute_failed'].includes(String(item?.status || '').toLowerCase())).length
            setNoticeCount(unread)
          }).catch(() => { /* Keep the pending approval badge if the inbox is unavailable. */ })
        }
        read()
        const changed = () => read()
        window.addEventListener('dsh-desktop:notifications-changed', changed)
        window.addEventListener('focus', changed)
        return () => {
          disposed = true
          window.removeEventListener('dsh-desktop:notifications-changed', changed)
          window.removeEventListener('focus', changed)
        }
      }, [accountConnected])
      useEffect(() => {
        const open = event => {
          // While the upstream enterprise sign-in panel is open, its own section
          // navigation owns the active tab; keep that legacy shell mounted.
          if (settingsOpen === true && requestedSettingsLegacy && settingsPageFor(event.detail?.id)) return
          openSection(event.detail?.id)
        }
        const openPage = event => {
          if (settingsOpen === true && requestedSettingsLegacy && settingsPageFor(event.detail?.page)) return
          openSection(event.detail?.page)
        }
        window.addEventListener(OPEN_SETTINGS_SECTION_EVENT, open)
        window.addEventListener('dtt:open-settings-page', openPage)
        const openApprovals = () => { setMenuOpen(false); setApprovalsOpen(true) }
        window.addEventListener('dsh-desktop:open-approvals', openApprovals)
        const unsubscribe = window.dshDesktopEnterprise?.onLoginLink?.(() => openSection(ENTERPRISE_SECTION_ID))
        return () => {
          window.removeEventListener(OPEN_SETTINGS_SECTION_EVENT, open)
          window.removeEventListener('dtt:open-settings-page', openPage)
          window.removeEventListener('dsh-desktop:open-approvals', openApprovals)
          unsubscribe?.()
        }
      }, [openSection, settingsOpen])
      useEffect(() => {
        const publish = open => window.dispatchEvent(new CustomEvent('dsh-desktop:settings-visibility', { detail: { open } }))
        publish(settingsOpen === true)
        return () => publish(false)
      }, [settingsOpen])
      useEffect(() => { if (settingsOpen) { setMenuOpen(false); setApprovalsOpen(false); setLogoutOpen(false); setLogoutFailed(false) } }, [settingsOpen])
      useEffect(() => {
        if (identity.account?.connected === false) { setApprovalsOpen(false); setLogoutOpen(false) }
      }, [identity.account?.connected])
      const name = [identity.account?.user?.display_name, identity.account?.user?.username, identity.account?.user?.id].find(value => typeof value === 'string' && value.trim())
      const label = name || t(identity.account ? 'signedOut' : identity.error ? 'identityError' : 'identityLoading')
      const connected = identity.account?.connected === true
      const credits = identity.error ? null : usageText(identity.account?.usage, t('numberLocale'), t)
      const [pairing, setPairing] = useState(false)
      const [pairFailed, setPairFailed] = useState(false)
      const busy = identity.busy || pairing
      const pairPhone = async () => {
        if (busy) return
        setPairing(true)
        setPairFailed(false)
        try {
          await window.dshDesktop.openMobilePairing()
          if (alive.current) setMenuOpen(false)
        } catch {
          if (alive.current) { setPairFailed(true); setMenuOpen(true) }
        } finally {
          if (alive.current) setPairing(false)
        }
      }
      useEffect(() => {
        if (!menuOpen || busy) return undefined
        const close = () => setMenuOpen(false)
        const recordPointer = event => { themeOrigin.current = { x: event.clientX, y: event.clientY } }
        window.addEventListener('blur', close)
        window.addEventListener('pointerdown', recordPointer, true)
        return () => {
          window.removeEventListener('blur', close)
          window.removeEventListener('pointerdown', recordPointer, true)
        }
      }, [menuOpen, busy])
      const openAccountSettings = () => openSection(ENTERPRISE_SECTION_ID)
      const confirmLogout = async () => {
        if (busy) return
        setLogoutFailed(false)
        try {
          await identity.logout()
          if (alive.current) { setLogoutOpen(false); setApprovalsOpen(false); trigger.current?.focus() }
        } catch { if (alive.current) setLogoutFailed(true) }
      }
      const badge = pending > 0 ? h(AccountBadge, { count: pending }) : null
      const triggerLabel = `${t('accountMenu')}: ${label}${pending > 0 ? ` · ${t('approvalsPending')} ${pending}` : ''}`
      const profile = useDisplayProfile(identity.account?.user?.avatar === undefined ? accountIdentity(identity.account) : null)
      const avatarProps = {
        signedIn: connected,
        nickname: identity.account?.user?.username || name,
        src: connected ? accountAvatar(identity.account.user, profile) : null,
        fallback: connected && profile?.avatar ? accountAvatar(identity.account.user) : null,
        attempt: identity.imageAttempt,
        onImageError: identity.imageFailed
      }
      const toggleTheme = () => {
        setMenuOpen(false)
        const origin = themeOrigin.current
        themeOrigin.current = null
        const workspaceToggle = document.querySelector('[data-workspace-theme-toggle]')
        if (workspaceToggle) {
          // Dispatch with the menu click point so the circular reveal matches
          // the sidebar toggle's transition and originates where the user clicked.
          workspaceToggle.dispatchEvent(new MouseEvent('click', {
            bubbles: true, cancelable: true, view: window,
            clientX: origin?.x ?? 0, clientY: origin?.y ?? 0
          }))
        } else window.dispatchEvent(new CustomEvent('dsh-desktop:set-theme', { detail: { mode: darkTheme ? 'light' : 'dark' } }))
      }
      const versionLabel = desktopVersion ? (desktopVersion.startsWith('v') ? desktopVersion : `v${desktopVersion}`) : ''
      const launcher = h('div', { className: workspace ? 'dshAccountLauncher dshAccountLauncherWorkspace' : 'dshAccountLauncher', 'data-dsh-account-launcher': '' },
        h(Menu, { open: menuOpen, animatePresence: workspace, onClose: () => { if (!busy) setMenuOpen(false) }, side: 'top', align: 'start', portal: true, autoFocus: true, className: 'dshAccountMenuAnchor', listClassName: `dshAccountMenu${workspace ? ' dshAccountMenuWorkspace dshWorkspacePopup' : wide ? ' dshAccountMenuWide' : ''}`,
          anchor: h('button', { ref: trigger, type: 'button', className: `dshAccountTrigger${wide ? '' : ' dshAccountTriggerRail'}`, 'aria-label': triggerLabel, title: wide ? undefined : label, 'aria-haspopup': 'menu', 'aria-expanded': menuOpen, disabled: settingsOpen || busy, onClick: () => {
            setPairFailed(false)
            setMenuOpen(previous => !previous)
            if (!menuOpen) void identity.refresh('account').catch(() => { /* Preserve the displayed account if refreshing fails. */ })
          } },
            h('span', { className: 'dshAccountAvatarWrap' }, h(AccountAvatar, avatarProps), badge),
            wide && h('span', { className: 'dshAccountTriggerCopy' }, h('span', null, label)), wide && h(IconChevronDownOutlineRegular)) },
          h('div', { className: 'dshAccountMenuIdentity dshAccountMenuProfile', 'data-dsh-sidebar-account-menu': '' }, h(AccountAvatar, avatarProps),
            h('div', { className: 'dshAccountMenuProfileText' },
              h('div', { className: 'dshAccountMenuNameRow' }, h('strong', null, label), versionLabel && h('span', { className: 'dshAccountMenuVersion' }, versionLabel)),
              h('small', null, t(connected ? 'workspaceSubtitle' : 'signInHint')))),
          connected && h(MenuItemButton, { icon: h(AccountMenuIcon, { kind: 'account' }), disabled: busy, onSelect: () => { setMenuOpen(false); window.dispatchEvent(new CustomEvent('dtt:open-workspace-route', { detail: { route: '/ai-profile' } })) } }, t('activityProfile')),
          h(MenuItemButton, { icon: h(AccountMenuIcon, { kind: 'palette' }), disabled: busy, onSelect: () => openSection('appearance') }, t('brandAppearance')),
          h(MenuItemButton, { icon: h(AccountMenuIcon, { kind: 'theme' }), disabled: busy, onSelect: toggleTheme }, t(darkTheme ? 'themeLight' : 'themeDark')),
          connected
            ? h(MenuItemButton, { icon: h(AccountMenuIcon, { kind: 'logout' }), separatorBefore: true, danger: true, className: 'dshAccountMenuDangerItem', disabled: busy, onSelect: () => { setMenuOpen(false); setLogoutFailed(false); setLogoutOpen(true) } }, t('logout'))
            : h(MenuItemButton, { icon: h(AccountMenuIcon, { kind: 'login' }), separatorBefore: true, disabled: busy, onSelect: openAccountSettings }, t('login')),
          (pairFailed || identity.error) && h('p', { className: 'dshAccountMenuError', role: 'alert' }, t(pairFailed ? 'phoneError' : 'identityError')),
          (pairFailed || identity.error) && h(MenuItemButton, { disabled: busy, onSelect: pairFailed ? pairPhone : () => identity.refresh() }, t('again'))))
      const noticeBadge = noticeCount > 0 ? noticeCount : pending
      const railDock = workspace && h('div', { className: 'dshWorkspaceRailDock' },
        h('button', { type: 'button', className: 'dshWorkspaceRailDockButton', 'aria-label': t('notifications'), title: t('notifications'), 'data-dsh-rail-notifications': '', onClick: () => window.dispatchEvent(new CustomEvent('dtt:open-notifications')) },
          h(RailBellIcon), h('span', null, t('notifications')),
          noticeBadge > 0 && h('span', { className: 'dshWorkspaceRailDockBadge', 'aria-label': `${noticeBadge}` }, noticeBadge > 99 ? '99+' : String(noticeBadge))),
        h('button', { type: 'button', className: 'dshWorkspaceRailDockButton', 'aria-label': t('settings'), title: t('settings'), 'data-dsh-rail-settings': '', onClick: () => openSection('general') },
          h(RailGearIcon), h('span', null, t('settings'))),
        launcher)
      return h(React.Fragment, null,
        workspace ? railDock : launcher,
        Boolean(window.dshEnterpriseChat) && h(ApprovalsDialog, { open: approvalsOpen, onClose: closeApprovals, t }),
        h(LogoutDialog, { open: logoutOpen, busy, failed: logoutFailed, onCancel: closeLogout, onConfirm: () => { void confirmLogout() }, t }))
    }

    // The stock preset descriptions have no translation override. Limit product
    // copy to these built-in cards, leaving imported presets and prompts intact.
    function productHintsCss(t) {
      const presets = '[data-dsh-settings-content] [data-plugin="@deepseek-ai/dsh-client-ui-agent-preset"]'
      const description = '[data-testid="schedule-recommendations"] [id$="-pluginCompat-description"]'
      return `
        ${presets} [data-dsh-preset-heading] + p,
        ${presets} :is([data-agent-preset-id="cordis"], [data-agent-preset-id="desktop-repair"]) > button[aria-pressed] > span:nth-child(2),
        ${description} {display:none}
        ${presets} [data-agent-preset-id="cordis"] > button[aria-pressed]::after {content:${cssString(t('creatorHint'))}}
        ${presets} [data-agent-preset-id="desktop-repair"] > button[aria-pressed]::after {content:${cssString(t('repairHint'))}}
        ${presets} :is([data-agent-preset-id="cordis"], [data-agent-preset-id="desktop-repair"]) > button[aria-pressed]::after {
          display:block;color:var(--dsw-alias-label-secondary);font-size:13px;line-height:1.5;text-align:start;
        }
        [data-testid="schedule-recommendations"] span:has(> [id$="-pluginCompat-description"])::before {
          content:${cssString(t('compatibilityHint'))};color:var(--dsw-alias-label-secondary);font-size:13px;line-height:1.5;
        }
      `
    }

    const DESKTOP_UI_CSS = `
      /* The hero frame slot wraps the scrollport. Reserve the same responsive
         height as the orbit, so the scroll origin includes its top edge. */
      #dsh-panel-work [data-content-phase="hero"] [data-conversation-scroll]:has(> [data-composer-seat] .dshWorkWelcomeArt) {
        container: dsh-work-welcome / size;
        padding-block-end: clamp(80px, 23vh, 196px);
      }
      /* The absolutely positioned PPT picker needs a full preview row and
         clearance below its labels. Its viewport still owns template scrolling. */
      #dsh-panel-work [data-content-phase="hero"] [data-conversation-scroll]:has(> [data-composer-seat] [data-office-ppt-template-panel]) {
        padding-block-end: 216px;
      }
      #dsh-panel-work [data-content-phase="hero"] [data-composer-seat]:has(.dshWorkWelcomeArt) {
        --tt-welcome-art-width: min(456px, 78cqw, 68cqh);
        --tt-welcome-art-gap: clamp(6px, 2cqh, 16px);
        padding-block-start: calc(var(--tt-welcome-art-width) * 208 / 456 + var(--tt-welcome-art-gap));
      }
      #dsh-panel-work [data-content-phase="hero"] .dshWorkWelcomeArt {
        position: absolute;
        bottom: calc(100% + var(--tt-welcome-art-gap));
        inline-size: var(--tt-welcome-art-width);
        margin-block-end: 0;
      }

      /* The active chip inverts the theme's text and canvas as a pair. */
      body[data-dsh-desktop-ui] button:is([data-office-mode],[data-desktop-ppt])[aria-pressed="true"] {
        background:var(--dsw-alias-label-primary) !important;
        color:var(--dsw-alias-bg-base) !important;
      }
      body:has([data-dsh-account-launcher]) [data-dsh-mobile-entry] { display:none !important; }

      html[data-platform="darwin"] body[data-dsh-workspace-scene="chat"]:has([data-workspace-sidebar-toggle])
        [data-dsh-sidebar-root] [data-sidebar-toggle]{display:none}
      body[data-dsh-workspace-scene="chat"]:has([data-workspace-sidebar-toggle]) [data-dsh-sidebar-root]
        :is([data-slot="sidebar.primaryNavigation"]:is([data-plugin="dsh-desktop-client-ui"],[data-plugin="dtt-desktop-ui"]) > nav,
            [data-dsh-sidebar-quick-switcher]:has([data-dsh-workbench-switcher])){display:none}
      [data-dsh-settings-section]:has(>*>[data-dsh-settings-content]){
        grid-template-columns:max-content minmax(0,1fr);
      }
      [data-dsh-settings-section]>:has(>[data-dsh-settings-content]){
        grid-area:1/2/3/3;
        display:flex;
        flex-direction:column;
        min-width:0;
        min-height:0;
      }
      [data-dsh-settings-section]>:has(>[data-dsh-settings-content])>[data-dsh-settings-header]{flex:none}
      [data-dsh-settings-section]>:has(>[data-dsh-settings-content])>[data-dsh-settings-content]{flex:1}
      [data-dsh-settings-nav-entry]:has([data-icon="dsw-icon-personalization-outline-medium"]),
      [data-dsh-settings-sidebar-footer] [data-dsh-enterprise-entry],
      [data-dsh-settings-content] [data-plugin="dsh-desktop-workbenches"][data-slot-item]{
        display:none !important;
      }
      [data-dsh-settings-content] [data-slot="settings.general.item"]>[data-slot-item]:has(+[data-plugin="dsh-desktop-workbenches"][data-slot-item])>:last-child{
        border-bottom:0;
      }
      [data-dsh-settings-nav-entry]>svg:is([data-icon="dsw-icon-api-outline-medium"],[data-icon="dsw-icon-info-outline-medium"]){
        width:16px;
        height:16px;
      }
      :is([data-dsh-settings-overlay]>[data-dsh-settings-section],.dshApprovalsDialog){
        --dsh-dialog-muted-surface:color-mix(in srgb,var(--dsw-alias-label-primary) 4%,var(--dsw-alias-bg-layer-2));
        position:relative;
        border-radius:24px;
        background:var(--dsw-alias-bg-layer-2);
      }
      [data-dsh-settings-overlay]>[data-dsh-settings-section]{
        width:920px;
        max-width:calc(100vw - 32px);
        height:min(614px,calc(100dvh - 2 * max(16px,var(--dsh-frame-overlay-top,16px))));
        overflow:visible;
      }
      .dshApprovalsDialog{overflow:clip}
      [data-dsh-settings-section]>nav{
        border-start-start-radius:inherit;
        border-end-start-radius:inherit;
      }
      @media(min-width:768px){
        [data-dsh-settings-section]:has(>*>[data-dsh-settings-content])>:first-child{
          box-sizing:border-box;
          border-start-start-radius:inherit;
          border-inline-end:1px solid var(--dsw-alias-border-l1);
          background:var(--dsh-dialog-muted-surface);
        }
        [data-dsh-settings-section]:has(>*>[data-dsh-settings-content])>nav{border-start-start-radius:0}
      }
      [data-dsh-settings-section]>:has(>[data-dsh-settings-content]){
        border-start-end-radius:inherit;
        border-end-end-radius:inherit;
        overflow:clip;
      }
      [data-dsh-settings-overlay]>[data-dsh-settings-backdrop]{
        background:var(--dsw-alias-bg-mask-3);
        backdrop-filter:none;
      }
      [role=presentation]:has(>.dshApprovalsDialog)>[aria-hidden=true]::after{background:var(--dsw-alias-bg-mask-3)}
      :is([data-dsh-settings-section]>nav,.dshApprovalsDialog>.dshApprovalsPanel>.dshApprovalsNav){
        box-sizing:border-box;
        width:192px;
        min-height:0;
        gap:6px;
        padding:14px 10px;
        overflow-y:auto;
        border-inline-end:1px solid var(--dsw-alias-border-l1);
        background:var(--dsh-dialog-muted-surface);
      }
      :is([data-dsh-settings-nav-title],.dshApprovalsNavTitle){
        padding-inline:8px;
        color:var(--dsw-alias-label-secondary);
        font-size:14px;
        line-height:20px;
        font-weight:500;
      }
      :is([data-dsh-settings-section],.dshApprovalsDialog) :is([data-dsh-settings-nav-entry],.dshApprovalsNavCell){
        flex-shrink:0;
        width:100%;
        min-height:36px;
        height:auto;
        padding:8px;
        border-radius:8px;
        color:var(--dsw-alias-label-secondary);
        font-size:14px;
        line-height:20px;
        font-weight:500;
      }
      :is([data-dsh-settings-section],.dshApprovalsDialog) :is([data-dsh-settings-nav-entry],.dshApprovalsNavCell):hover{background:var(--dsw-alias-interactive-bg-hover)}
      :is([data-dsh-settings-section],.dshApprovalsDialog) :is([data-dsh-settings-nav-entry],.dshApprovalsNavCell)[aria-current=true]{
        background:var(--dsw-alias-interactive-bg-active);
        color:var(--dsw-alias-label-primary);
      }
      :is([data-dsh-settings-nav-entry],.dshApprovalsNavCell)>svg{
        width:20px;
        height:20px;
        color:var(--dsw-alias-label-secondary);
      }
      :is([data-dsh-settings-section],.dshApprovalsDialog) :is([data-dsh-settings-header],.dshApprovalsHeader){
        align-items:flex-start;
        justify-content:flex-end;
        height:auto;
        min-height:48px;
        padding:32px 52px 12px 32px;
      }
      :is([data-dsh-settings-title],.dshApprovalsTitle){
        flex:1;
        min-width:0;
        margin:0;
        color:var(--dsw-alias-label-primary);
        font-size:18px;
        line-height:24px;
        font-weight:500;
      }
      :is([data-dsh-settings-section],.dshApprovalsDialog) :is(.dshSettingsCloseControl,[data-dsh-settings-close]:not(.dshSettingsCloseControl *),.dshApprovalsClose){
        position:absolute;
        inset-block-start:18px;
        inset-inline-end:18px;
        flex:none;
        width:24px;
        height:24px;
      }
      :is([data-dsh-settings-section],.dshApprovalsDialog) :is([data-dsh-settings-close]:not(.dshSettingsCloseControl *),.dshApprovalsClose){
        border-radius:50%;
        corner-shape:round;
        color:var(--dsw-alias-label-secondary);
        background:var(--dsw-alias-interactive-bg-hover);
      }
      :is([data-dsh-settings-section],.dshApprovalsDialog) :is([data-dsh-settings-close]:not(.dshSettingsCloseControl *),.dshApprovalsClose):hover{background:var(--dsw-alias-interactive-bg-active)}
      :is([data-dsh-settings-section],.dshApprovalsDialog) :is([data-dsh-settings-content],.dshApprovalsOptions){padding:0 32px 28px}
      .dshDesktopSettingsOverlay [data-slot="settings.section"] [data-slot-item]>div>h2:first-child{display:none}
      .dshSettingsGeneral{display:flex;flex-direction:column;gap:20px;min-width:0}
      .dshSettingsGeneralGroup{min-width:0}
      .dshSettingsGeneralGroup>h3{margin:0;color:var(--dsw-alias-label-secondary);font-size:13px;font-weight:500}
      .dshSettingsGeneralGroup+.dshSettingsGeneralGroup{border-block-start:1px solid var(--dsw-alias-border-l1);padding-block-start:16px}
      /* A group can be registered before any of its settings. Keep the outlet
         mounted so a late contribution makes the group visible automatically. */
      .dshSettingsGeneralGroup:has([data-slot="settings.general.group"]>[data-slot-item]:only-child>[data-slot]:only-child:empty){display:none}
      .dshSettingsGeneralGroup:has([data-dsh-settings-general-item="updates"]){border-block-start:0;padding-block-start:0}
      .dshSettingsGeneralRow [data-slot="settings.general.group"]>[data-slot-item]>[data-slot]>[data-slot-item]:not(:has(~ [data-slot-item] > *, ~ [data-slot-error]))>:last-child{border-bottom:0}
      .dshDesktopSettingsOverlay [data-slot="settings.general.item"]>[data-plugin="@deepseek-ai/dsh-client-ui-theme"]>*{display:none}
      .dshSettingsGeneralRow{display:flow-root;min-width:0}
      .dshSettingsGeneralRow>[data-slot="settings.general.item"]>*{border-color:var(--dsw-alias-border-l1)}
      .dshSettingsGeneralRow:last-child>[data-slot="settings.general.item"]>*{border-bottom:0}
      .dshSettingsGeneralRow .dshSettingsInlineControl{flex-direction:row;align-items:center;justify-content:space-between}
      [data-dsh-settings-general-item="appearance"] :has(>button[aria-pressed]){
        display:grid;
        grid-template-columns:repeat(3,minmax(0,1fr));
      }
      [data-dsh-settings-general-item="appearance"] button[aria-pressed]{
        min-block-size:84px;
        padding:16px 8px;
        text-align:center;
      }
      .dshSettingsControl{min-width:0;background:transparent;color:inherit}
      .dshSettingsControl button.dshModelKeyToggle{position:absolute;inset-block-start:50%;inset-inline-end:4px;translate:0 -50%}
      @media(min-width:1024px){
        :is([data-dsh-settings-section]>nav,.dshApprovalsDialog>.dshApprovalsPanel>.dshApprovalsNav){width:240px}
      }
      @media(max-width:639px){
        :is([data-dsh-settings-section]>nav,.dshApprovalsDialog>.dshApprovalsPanel>.dshApprovalsNav){width:56px}
        :is([data-dsh-settings-nav-title],.dshApprovalsNavTitle,[data-dsh-settings-nav-entry]>span,.dshApprovalsNavLabel){
          position:absolute;
          width:1px;
          height:1px;
          overflow:hidden;
          clip-path:inset(50%);
          white-space:nowrap;
        }
        :is([data-dsh-settings-section],.dshApprovalsDialog) :is([data-dsh-settings-content],.dshApprovalsOptions){padding-inline:16px}
        :is([data-dsh-settings-section],.dshApprovalsDialog) :is([data-dsh-settings-header],.dshApprovalsHeader){padding-inline-start:16px}
      }
      @keyframes dshSettingsBackdropEnter{from{opacity:0}}
      @keyframes dshSettingsEnter{from{opacity:0;transform:scale(.85);filter:blur(4px)}}
      @keyframes dshSettingsBackdropExit{to{opacity:0}}
      @keyframes dshSettingsExit{to{opacity:0;transform:scale(.85);filter:blur(4px)}}
      @media(prefers-reduced-motion:no-preference){
        [data-dsh-settings-overlay]>[data-dsh-settings-backdrop],
        [role=presentation]:has(>.dshApprovalsDialog)>[aria-hidden=true]::after{animation:dshSettingsBackdropEnter ${DIALOG_MOTION_MS}ms ease-out}
        :is([data-dsh-settings-overlay]>[data-dsh-settings-section],.dshApprovalsDialog){animation:dshSettingsEnter ${DIALOG_MOTION_MS}ms cubic-bezier(.32,.72,0,1)}
        [data-dsh-settings-overlay]:has(>[data-dsh-settings-exiting])>[data-dsh-settings-backdrop],
        [role=presentation]:has(>.dshApprovalsDialog.dshSettingsExiting)>[aria-hidden=true]::after{animation:dshSettingsBackdropExit ${DIALOG_MOTION_MS}ms ease-out both}
        :is([data-dsh-settings-overlay]>[data-dsh-settings-exiting],.dshApprovalsDialog.dshSettingsExiting){
          pointer-events:none;
          animation:dshSettingsExit ${DIALOG_MOTION_MS}ms cubic-bezier(.32,.72,0,1) both;
        }
      }
      .dshUsageColumn{display:flex;flex-direction:column;gap:16px;width:100%;max-width:680px;margin:0 auto;min-width:0}
      .dshUsageActivity{display:flex;flex-direction:column;gap:6px;min-width:0}
      .dshUsageActivityHeader{display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:12px;padding:6px 2px 0}
      .dshUsageActivityHeader h3{margin:0;font-size:13px;line-height:18px;font-weight:500;color:var(--dsw-alias-label-secondary)}
      .dshUsageSwitches{display:flex;align-items:center;gap:12px;flex-wrap:wrap}
      .dshUsageMetricSwitch,.dshUsageModeSwitch{display:flex;align-items:center;gap:8px;font-size:13px;line-height:18px}
      .dshUsageSwitches button:not(.dshSettingsControl *){font:inherit;border:0;background:transparent;color:var(--dsw-alias-label-tertiary);padding:2px 6px;border-radius:6px;cursor:pointer}
      .dshUsageSwitches button[aria-pressed=true]:not(.dshSettingsControl *){color:var(--dsw-alias-label-primary);background:var(--dsw-alias-interactive-bg-hover);font-weight:500}
      .dshUsageHeatmapScroll{overflow-x:auto;padding-bottom:4px}
      .dshUsageHeatmap{display:grid;gap:4px;width:max-content;grid-template-columns:repeat(var(--dsh-usage-columns,38),13px);grid-template-rows:repeat(7,13px)}
      [data-usage-activity=year] .dshUsageBoardGrid{width:100%;grid-template-columns:repeat(var(--dsh-usage-columns),minmax(10px,1fr));grid-template-rows:repeat(7,auto)}
      .dshUsageBoardGrid .contribution-cell{display:block;border:0;padding:0}
      .dshUsageBoardGrid .contribution-cell:not([data-state=observed]){opacity:.45}
      .dshUsage .dshUsageHeatmap .dshUsageCell{box-sizing:border-box;width:13px;height:13px;border:0;padding:0;border-radius:3px;background:var(--dsw-alias-interactive-bg-hover);outline:none;cursor:default;transition:transform .12s ease}
      .dshUsage .dshUsageCell[data-level='1']{background:color-mix(in srgb,var(--dsw-alias-state-business-primary) 22%,var(--dsw-alias-interactive-bg-hover))}
      .dshUsage .dshUsageCell[data-level='2']{background:color-mix(in srgb,var(--dsw-alias-state-business-primary) 40%,var(--dsw-alias-interactive-bg-hover))}
      .dshUsage .dshUsageCell[data-level='3']{background:color-mix(in srgb,var(--dsw-alias-state-business-primary) 62%,var(--dsw-alias-interactive-bg-hover))}
      .dshUsage .dshUsageCell[data-level='4']{background:color-mix(in srgb,var(--dsw-alias-state-business-primary) 82%,var(--dsw-alias-interactive-bg-hover))}
      .dshUsage .dshUsageCell[data-level='5']{background:var(--dsw-alias-state-business-primary)}
      .dshUsage .dshUsageCell[data-state='future'],.dshUsage .dshUsageCell[data-state='outside']{box-shadow:inset 0 0 0 1px color-mix(in srgb,var(--dsw-alias-border-l2) 70%,transparent)}
      .dshUsage button.dshUsageCell:hover{transform:scale(1.1)}
      .dshUsage button.dshUsageCell:focus-visible{box-shadow:0 0 0 2px color-mix(in srgb,var(--dsw-alias-state-business-primary) 55%,transparent)}
      .dshUsageHeatmapFooter{display:flex;align-items:center;justify-content:space-between;gap:8px 16px;flex-wrap:wrap;margin-top:10px}
      .dshUsageLegend{display:flex;align-items:center;gap:4px;margin-left:auto;font-size:11px;color:var(--dsw-alias-label-secondary)}
      .dshUsageLegend .dshUsageCell{box-sizing:border-box;width:9px;height:9px;border:0;border-radius:3px;background:var(--dsw-alias-interactive-bg-hover)}
      .dshUsageLegend .contribution-cell{width:9px;height:9px}
      .dshUsageNote{margin:0;font-size:12px;line-height:1.6;color:var(--dsw-alias-label-secondary)}
      .dshUsageModels{min-width:0}
      @media(prefers-reduced-motion:reduce){.dshUsageCell{transition:none}.dshUsageCell:hover{transform:none}}
      .dshSettingsCloseControl{display:inline-flex;flex:none}
      .dshUsage{min-width:0}.dshUsageStorage{display:flex;flex-wrap:wrap;justify-content:space-between;gap:8px;font-size:14px}.dshUsageStorage>span:last-child,.dshUsage .dshSettingsHint{color:var(--dsw-alias-label-secondary)}.dshUsageProgress{width:100%;height:6px;margin-top:10px;accent-color:var(--dsw-alias-state-business-primary)}
      .dshUsageModel{margin-top:28px}.dshUsageHeader{display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:12px;margin-bottom:20px}.dshUsageHeader h3{margin:0;font-size:16px;font-weight:600}.dshUsageCalendarScroll{overflow-x:auto;padding-bottom:4px}.dshUsageMonths{display:grid;min-width:440px;gap:3px;margin-bottom:8px;color:var(--dsw-alias-label-secondary);font-size:12px}.dshUsageMonths span{white-space:nowrap;min-width:0;overflow:hidden;text-overflow:clip}.dshUsageMonths span:last-child{text-align:right}.dshUsageGrid{display:grid;grid-template-rows:repeat(7,1fr);min-width:440px;gap:3px}.dshUsageDay{aspect-ratio:1;border-radius:2px;background:var(--dsw-alias-interactive-bg-hover)}.dshUsageDay[data-level='1']{background:color-mix(in srgb,var(--dsw-alias-state-business-primary) 25%,var(--dsw-alias-interactive-bg-hover))}.dshUsageDay[data-level='2']{background:color-mix(in srgb,var(--dsw-alias-state-business-primary) 45%,var(--dsw-alias-interactive-bg-hover))}.dshUsageDay[data-level='3']{background:color-mix(in srgb,var(--dsw-alias-state-business-primary) 70%,var(--dsw-alias-interactive-bg-hover))}.dshUsageDay[data-level='4']{background:var(--dsw-alias-state-business-primary)}.dshUsageDay[data-level='unknown']{outline:1px dashed var(--dsw-alias-border-l2);outline-offset:-1px;background:transparent}.dshUsageTotals{margin:26px 0 12px}.dshUsageTotals dt{font-size:14px;color:var(--dsw-alias-label-secondary)}.dshUsageTotals dd{margin:8px 0 0;font-size:24px;font-weight:600;font-variant-numeric:tabular-nums}.dshUsage .dshSettingsHint{font-size:12px;line-height:1.6}
      .dshUsageOverview{display:flex;margin:0;border:1px solid var(--dsw-alias-border-l2);border-radius:12px;padding:14px 0;gap:0}.dshUsageOverview>div{flex:1;min-width:0;text-align:center;padding:0 10px;display:flex;flex-direction:column-reverse;gap:6px}.dshUsageOverview>div+div{border-left:1px solid var(--dsw-alias-border-l2)}.dshUsageOverview dt{font-size:12px;color:var(--dsw-alias-label-secondary)}.dshUsageOverview dd{margin:0;font-size:18px;font-weight:500;font-variant-numeric:tabular-nums;overflow-wrap:anywhere}.dshUsagePeriod{margin:10px 0 0}.dshUsageCalendarScroll{display:flex;flex-direction:column}.dshUsageMonths{order:1;margin:8px 0 0}.dshUsageFooter{display:flex;align-items:center;justify-content:space-between;gap:8px 16px;flex-wrap:wrap;margin-top:10px}.dshUsageFooter>.dshSettingsHint{margin:0}.dshUsageLegend{display:flex;align-items:center;justify-content:flex-end;flex:none;margin-left:auto;gap:4px;font-size:11px;color:var(--dsw-alias-label-secondary)}.dshUsageLegend .dshUsageDay{width:9px;height:9px}.dshUsageStorage{margin-top:24px;padding-top:20px;border-top:1px solid var(--dsw-alias-border-l2)}
      .dshSettingsSection{color:var(--dsw-alias-label-primary)}.dshSettingsSection h2{font-size:18px;font-weight:600;margin:0 0 20px}.dshSettingsRemote{height:max(360px,calc(min(800px,100vh - 80px) - 220px));position:relative;min-width:0}
      .dshSettingsStatus{padding:24px 0;font-size:14px}.dshSettingsTabs{display:flex;gap:8px;border-bottom:1px solid var(--dsw-alias-border-l2);padding-bottom:12px;margin-bottom:8px}
      :is(.dshSettingsSection,.dshSettingsStatus) button:not([role=tab],.dshUsageHeatmap *,.dshSettingsControl *){font:inherit;color:var(--dsw-alias-label-primary);border:1px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-layer-2);border-radius:var(--dsw-radius-md);padding:7px 12px;cursor:pointer}
      :is(.dshSettingsSection,.dshSettingsStatus) button:not([role=tab],.dshUsageHeatmap *,.dshSettingsControl *):hover{background:var(--dsw-alias-interactive-bg-hover)}
      .dshSettingsSection button:not([role=tab],.dshUsageHeatmap *,.dshSettingsControl *)[aria-selected=true]{background:var(--dsw-alias-interactive-bg-hover);font-weight:600}
      .dshSettingsSection button:not([role=tab],.dshUsageHeatmap *,.dshSettingsControl *):disabled{opacity:.5;cursor:default}
      .dshSettingsVersions{display:grid;grid-template-columns:1fr auto;gap:20px;padding:20px 0;border-bottom:1px solid var(--dsw-alias-border-l2);font-size:14px}.dshSettingsVersions dd{margin:0;color:var(--dsw-alias-label-secondary)}.dshSettingsButtons{display:flex;gap:12px;padding:20px 0;flex-wrap:wrap}
      /* flex:1 matches the official settings trigger. width:100% became the row flex base and wrapped the utility buttons. Wide utilities stay one row; the rail still stacks them. */
      .dshAccountLauncher{display:block;flex:1;width:auto;min-width:0}.dshAccountMenuAnchor{display:block;width:100%;min-width:0}[data-dsh-desktop-utilities][data-wide="true"]{flex:none;flex-wrap:nowrap}.dshAccountTrigger{anchor-name:--dsh-desktop-account-trigger;display:flex;align-items:center;gap:10px;width:100%;min-width:0;height:48px;box-sizing:border-box;padding:6px 10px;border:0;border-radius:var(--dsw-radius-md);background:transparent;color:var(--dsw-alias-label-primary);font:inherit;text-align:left;cursor:pointer}.dshAccountTrigger:hover,.dshAccountTrigger[aria-expanded=true]{background:var(--dsw-alias-interactive-bg-hover)}.dshAccountTrigger:focus-visible{outline:2px solid var(--dsw-alias-state-business-primary);outline-offset:-2px}.dshAccountTrigger:disabled{cursor:default}.dshAccountTriggerRail{width:36px;height:36px;padding:4px;margin:auto;justify-content:center}.dshAccountTrigger>svg{flex:none;color:var(--dsw-alias-label-tertiary)}
      .dshAccountAvatar{display:flex;align-items:center;justify-content:center;flex:none;width:28px;height:28px;border-radius:50%;overflow:hidden;background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-primary);font-size:11px;font-weight:600}.dshAccountAvatar[data-avatar-variant='image']{background:none}.dshAccountAvatar[data-avatar-variant='initial']{--dsw-alias-user-avatar-fill:light-dark(rgb(202 205 212),rgb(95 95 96));--dsw-alias-user-avatar-ink:#fff;background:var(--dsw-alias-user-avatar-fill);color:var(--dsw-alias-user-avatar-ink);font-weight:500}.dshAccountAvatarWrap{position:relative;display:flex;flex:none}.dshAccountBadge{display:inline-flex;align-items:center;justify-content:center;box-sizing:border-box;min-width:16px;height:16px;padding:0 4px;border-radius:8px;background:var(--dsw-alias-state-error-primary);color:#fff;font-size:10px;font-weight:600;line-height:1}.dshAccountAvatarWrap>.dshAccountBadge{position:absolute;top:-4px;right:-6px}.dshAccountMenuRow{display:flex;align-items:center;gap:8px;min-width:0}.dshAccountTriggerCopy{display:flex;flex-direction:column;gap:2px;flex:1;min-width:0;font-size:13px}.dshAccountTriggerCopy>span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.dshAccountTriggerCopy small,.dshAccountMenuIdentity small{color:var(--dsw-alias-label-secondary);font-size:11px;font-weight:400}
      .dshAccountMenu{min-width:248px;max-width:min(320px,calc(100vw - 24px))}.dshAccountMenuWide{position-anchor:--dsh-desktop-account-trigger;box-sizing:border-box;width:anchor-size(width);min-width:0;max-width:none;left:anchor(left)!important}.dshAccountMenuIdentity{display:flex;align-items:center;gap:12px;padding:10px 10px 14px;margin-bottom:4px;border-bottom:1px solid var(--dsw-alias-border-l2);color:var(--dsw-alias-label-primary)}.dshAccountMenuIdentity>div{display:flex;flex-direction:column;gap:4px;min-width:0}.dshAccountMenuIdentity strong{font-size:14px;font-weight:500;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.dshAccountMenuError{font-size:12px;line-height:1.5;padding:4px 10px;color:var(--dsw-alias-label-secondary)}
      .dshAccountMenuIdentity>.dshAccountMenuCredits{flex:none;margin-left:auto;text-align:right;max-width:48%}.dshAccountMenuCredits strong{font-variant-numeric:tabular-nums}.dshAccountMenuIdentity>div:not(.dshAccountMenuCredits){flex:1;min-width:0}
      .dshAccountDialog{width:min(420px,100%)}.dshAccountDialogActions{display:flex;justify-content:flex-end;gap:8px}.dshAccountDialogActions button{font:inherit;color:var(--dsw-alias-label-primary);border:1px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-layer-2);border-radius:var(--dsw-radius-md);padding:7px 14px;cursor:pointer}.dshAccountDialogActions button:hover{background:var(--dsw-alias-interactive-bg-hover)}.dshAccountDialogActions button:disabled{opacity:.5;cursor:default}.dshAccountDialogActions .dshAccountDialogDanger{border-color:transparent;background:var(--dsw-alias-state-error-primary);color:#fff}.dshAccountDialogActions .dshAccountDialogDanger:hover{background:var(--dsw-alias-state-error-primary);opacity:.9}.dshAccountDialogError{margin:0;font-size:13px;line-height:1.5;color:var(--dsw-alias-state-error-primary)}
      [role="dialog"].dshApprovalsDialog{
        width:min(920px,100%);
        height:min(614px,calc(100dvh - 2 * max(24px,var(--dsh-frame-overlay-top,24px))));
        padding:0;
        gap:0;
      }
      .dshApprovalsPanel{display:flex;flex:1;min-height:0;min-width:0}
      .dshApprovalsNav{box-sizing:border-box;display:flex;flex-direction:column;flex:none;gap:18px;width:188px;min-height:0;padding:22px 12px;overflow-y:auto}.dshApprovalsNavTitle{padding:0 12px;color:var(--dsw-alias-label-primary);font-size:16px;font-weight:500;line-height:24px}.dshApprovalsNavList{display:flex;flex-direction:column;gap:4px;overflow-y:auto}
      .dshApprovalsNavCell{box-sizing:border-box;display:flex;align-items:center;gap:8px;height:40px;padding:9px 16px 9px 12px;border:0;border-radius:var(--dsw-radius-md);background:transparent;color:var(--dsw-alias-label-primary);font:inherit;font-size:14px;font-weight:400;line-height:22px;text-align:left;cursor:pointer}.dshApprovalsNavCell:hover{background:var(--dsw-specific-sidebar-nav-item-hover)}.dshApprovalsNavCell[aria-current=true]{background:var(--dsw-specific-sidebar-nav-item-active)}.dshApprovalsNavIcon{flex:none}.dshApprovalsNavLabel{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
      .dshApprovalsContent{display:flex;flex-direction:column;flex:1;min-width:0}.dshApprovalsHeader{box-sizing:border-box;display:flex;flex:none;align-items:flex-start;justify-content:flex-end;gap:8px;height:54px;padding:20px 14px 8px 10px}.dshApprovalsClose{display:inline-flex;align-items:center;justify-content:center;width:28px;height:28px;border:0;border-radius:var(--dsw-radius-sm);background:transparent;color:var(--dsw-alias-label-primary);cursor:pointer}.dshApprovalsClose:hover{background:var(--dsw-alias-interactive-bg-hover)}
      .dshApprovalsOptions{display:flex;flex-direction:column;flex:1;min-height:0;padding:0 24px 24px}.dshApprovalsOptions .dshSettingsRemote{flex:1;min-height:0;height:auto}
      @media(max-width:640px){.dshSettingsRemote{height:max(300px,calc(100vh - 280px))}.dshApprovalsNav{width:152px;gap:14px;padding:18px 8px}.dshApprovalsOptions{padding:0 16px 16px}}
      /* DTT workspace account popover: compact, scrollless card with a real sign-out action. */
      .dshAccountMenuWorkspace{box-sizing:border-box;width:252px!important;min-width:252px!important;max-width:min(252px,calc(100vw - 24px))!important;max-height:calc(100dvh - var(--dtt-overlay-content-top,var(--dsh-workspace-bar,var(--dsh-windows-titlebar-height,0px))) - 24px)!important;overflow-x:hidden!important;overflow-y:auto!important;padding:8px!important;border:0!important;border-radius:18px!important;background:var(--dsw-alias-bg-layer-1)!important;box-shadow:0 12px 38px rgba(0,0,0,.16),inset 0 0 0 1px var(--dsw-alias-border-l2)!important;scrollbar-width:none}
      .dshAccountMenuWorkspace::-webkit-scrollbar{display:none;width:0;height:0}
      .dshAccountMenuWorkspace .dshAccountMenuIdentity.dshAccountMenuProfile{display:flex;align-items:center;gap:10px;padding:8px 8px 12px;margin:0 0 4px;border-bottom:1px solid var(--dsw-alias-border-l1);color:var(--dsw-alias-label-primary)}
      .dshAccountMenuWorkspace .dshAccountMenuProfile .dshAccountAvatar{width:34px;height:34px;font-size:12px}
      .dshAccountMenuWorkspace .dshAccountMenuProfileText{flex:1;min-width:0;display:flex;flex-direction:column;gap:3px}
      .dshAccountMenuWorkspace .dshAccountMenuNameRow{display:flex;align-items:center;gap:6px;min-width:0}
      .dshAccountMenuWorkspace .dshAccountMenuNameRow strong{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:13px;line-height:18px;font-weight:600;color:var(--dsw-alias-label-primary)}
      .dshAccountMenuWorkspace .dshAccountMenuVersion{flex:none;padding:1px 6px;border-radius:6px;background:color-mix(in srgb,var(--dsw-alias-state-business-primary) 14%,transparent);color:var(--dsw-alias-state-business-primary);font-size:10px;line-height:15px;font-weight:600}
      .dshAccountMenuWorkspace .dshAccountMenuProfileText small{font-size:11px;line-height:15px;color:var(--dsw-alias-label-secondary)}
      .dshAccountMenuWorkspace [role=menuitem]{box-sizing:border-box;display:flex;align-items:center;gap:9px;width:100%;min-height:38px;padding:8px 10px!important;border:0;border-radius:12px!important;background:transparent;color:var(--dsw-alias-label-primary);font:inherit;font-size:13px!important;font-weight:500!important;text-align:left;cursor:pointer}
      .dshAccountMenuWorkspace [role=menuitem]:hover,.dshAccountMenuWorkspace [role=menuitem]:focus-visible{background:var(--dsw-alias-interactive-bg-hover)!important}
      .dshAccountMenuWorkspace [role=menuitem] > svg{width:16px;height:16px;flex:none;color:var(--dsw-alias-label-secondary)}
      .dshAccountMenuWorkspace [role=separator]{height:1px;margin:6px 4px;background:var(--dsw-alias-border-l1)}
      .dshAccountMenuWorkspace .dshAccountMenuDangerItem,.dshAccountMenuWorkspace [role=menuitem][data-danger]{color:var(--dsw-alias-state-error-primary)!important;margin-top:4px;border-top:0}
      .dshAccountMenuWorkspace .dshAccountMenuDangerItem svg{color:var(--dsw-alias-state-error-primary)!important}
    `

    const CLAIMED_ECHO_EMPTY = []
    // The chat user stack already caps itself at 70.2% of the content column
    // and sits on the right of a full-width row. A second 70.2% box around
    // that stack left the phone echo short of the same right edge.
    const CLAIMED_ECHO_CSS = `
      .dshClaimedEcho{display:flex;flex-direction:column;align-items:flex-end;gap:6px;width:100%}
      .dshClaimedEchoStack{box-sizing:border-box;width:100%;display:flex;flex-direction:column;align-items:flex-end}
      .dshClaimedEchoBubble{box-sizing:border-box;max-width:min(calc(var(--dsh-chat-content-width, 748px) * .702), 82%);background:var(--dsw-specific-bubble);border-radius:var(--dsw-radius-xl);padding:10px 16px;font-size:var(--dsh-content-font-size, 14px);line-height:calc(22px + var(--dsh-content-font-delta, 0px));color:var(--dsw-alias-label-primary);white-space:pre-wrap;word-break:break-word}
    `

    function claimedEchoApi() {
      try {
        const loaded = require('dsh-desktop-enterprise/claimed-echo')
        if (typeof loaded?.claimedUserMessages === 'function' && typeof loaded?.visibleClaimedMessages === 'function') return loaded
      } catch {}
      return { claimedUserMessages: claimedUserMessagesFallback, visibleClaimedMessages: visibleClaimedMessagesFallback }
    }

    function claimedUserMessagesFallback(priorPending, splice) {
      if (splice == null || typeof splice !== 'object') return []
      const removed = splice.removedCount ?? 0
      if (!(removed > 0) || splice.outcome === 'canceled') return []
      const pending = materializeClaimedPending(priorPending)
      const start = Number.isInteger(splice.start) ? splice.start : 0
      const messages = []
      for (const message of pending.slice(start, start + removed)) {
        if (message == null || message.source?.kind !== 'user') continue
        const text = claimedMessageText(message.content)
        if (text === '') continue
        messages.push(claimedEchoRow(message.id, message.source?.rpcId, text))
      }
      return messages
    }

    function materializeClaimedPending(pending) {
      if (pending == null || typeof pending !== 'object') return []
      const splices = []
      let current = pending
      while (current && current.kind === 'splice') {
        splices.push(current)
        current = current.previous
      }
      const messages = Array.isArray(current?.ids) ? [...current.ids] : []
      for (const splice of splices.reverse()) {
        const start = Number.isInteger(splice.start) ? splice.start : 0
        const removed = Number.isInteger(splice.removedCount) ? splice.removedCount : 0
        const inserted = Array.isArray(splice.inserted) ? splice.inserted : []
        messages.splice(start, removed, ...inserted)
      }
      return messages
    }

    function claimedMessageText(content) {
      if (typeof content === 'string') return content.trim()
      if (!Array.isArray(content)) return ''
      let text = ''
      for (const block of content) {
        if (typeof block === 'string') text += block
        else if (block != null && block.type === 'text' && typeof block.text === 'string') text += block.text
      }
      return text.trim()
    }

    function claimedEchoRow(id, rpcId, text) {
      const row = { text }
      const present = presentClaimedId(id)
      const requestId = presentClaimedId(rpcId)
      if (present !== undefined) row.id = present
      if (requestId !== undefined) row.rpcId = requestId
      return row
    }

    function presentClaimedId(value) {
      if (value == null || value === '') return undefined
      const id = String(value)
      return id === '' ? undefined : id
    }

    function visibleClaimedMessagesFallback(messages, entries, options) {
      if (!Array.isArray(messages)) return []
      const loggedIds = new Set()
      const loggedRpcIds = new Set()
      if (Array.isArray(entries)) {
        for (const entry of entries) {
          const event = entry?.event ?? entry
          if (event == null || event.type !== 'user/message' || event.data == null) continue
          const data = event.data
          const message = data.message != null && typeof data.message === 'object' ? data.message : data
          const source = message.source ?? data.source
          if (source?.kind !== 'user') continue
          const id = presentClaimedId(message.id ?? data.id)
          const rpcId = presentClaimedId(source.rpcId)
          if (id !== undefined) loggedIds.add(id)
          if (rpcId !== undefined) loggedRpcIds.add(rpcId)
        }
      }
      if (Array.isArray(options?.matches)) {
        for (const match of options.matches) {
          if (match == null || typeof match !== 'object') continue
          const id = presentClaimedId(match.id)
          const rpcId = presentClaimedId(match.rpcId)
          if (id !== undefined) loggedIds.add(id)
          if (rpcId !== undefined) loggedRpcIds.add(rpcId)
        }
      }
      const localRequestIds = new Set()
      const values = options?.localRequestIds
      if (values != null && typeof values !== 'string' && typeof values[Symbol.iterator] === 'function') {
        for (const id of values) {
          const requestId = presentClaimedId(id)
          if (requestId !== undefined) localRequestIds.add(requestId)
        }
      }
      return messages.filter((message) => {
        if (message == null || typeof message.text !== 'string' || message.text === '') return false
        const id = presentClaimedId(message.id)
        const rpcId = presentClaimedId(message.rpcId)
        if (id === undefined && rpcId === undefined) return false
        if (rpcId !== undefined && localRequestIds.has(rpcId)) return false
        if (id !== undefined && loggedIds.has(id)) return false
        if (rpcId !== undefined && loggedRpcIds.has(rpcId)) return false
        return true
      })
    }

    function installClaimedEcho(ctx) {
      if (typeof ctx.uiConversation?.events?.register !== 'function' || typeof ctx.slots?.inject !== 'function') return
      const echo = claimedEchoApi()
      const rememberedLocalRequests = new Set()
      const localRequestSnapshots = new WeakMap()
      const chatSources = new Map()
      const snapshotLocalRequestIds = (session) => {
        if (session == null) return CLAIMED_ECHO_EMPTY
        const submissions = session.getSnapshot?.()?.pendingSubmissions
        const ids = []
        if (Array.isArray(submissions)) {
          for (const item of submissions) {
            const id = item?.requestId
            // Queued sends are not drawn by the composer, so their echo is the only early bubble.
            if (item?.placement === 'queued' || typeof id !== 'string' || id === '') continue
            rememberedLocalRequests.add(id)
            ids.push(id)
          }
        }
        const key = ids.join('\n')
        const cached = localRequestSnapshots.get(session)
        if (cached?.key === key) return cached.ids
        const next = { key, ids }
        localRequestSnapshots.set(session, next)
        return ids
      }
      const chatSourceFor = (sessionId) => {
        if (typeof sessionId !== 'string') return undefined
        const cached = chatSources.get(sessionId)
        if (cached !== undefined) return cached
        if (typeof ctx.uiConversation?.binding !== 'function') return undefined
        try {
          const source = ctx.uiConversation.binding(sessionId).target('chat')
          chatSources.set(sessionId, source)
          return source
        } catch {
          return undefined
        }
      }
      const claimedEchoNodeMatches = (snapshot) => {
        const order = snapshot?.order
        const nodes = snapshot?.nodes
        if (!Array.isArray(order) || nodes == null || typeof nodes.get !== 'function') return CLAIMED_ECHO_EMPTY
        const matches = []
        for (const key of order) {
          const node = nodes.get(key)
          if (node == null || (node.kind !== 'user' && node.kind !== 'steering')) continue
          const data = node.data
          if (data == null || typeof data !== 'object') continue
          const id = data.messageId ?? data.id
          const rpcId = data.source?.rpcId
          if ((id == null || id === '') && (typeof rpcId !== 'string' || rpcId === '')) continue
          matches.push({ id, rpcId })
        }
        return matches
      }
      const ClaimedEchoView = function ClaimedEchoView({ node, claimedSessionId, renderFactorySlot }) {
        const binding = typeof claimedSessionId === 'string' && typeof ctx.sessions?.binding === 'function'
          ? ctx.sessions.binding(claimedSessionId)
          : undefined
        const source = binding?.eventSource
        const session = binding?.session
        const entries = useSyncExternalStore(
          (onStoreChange) => (typeof source?.subscribe === 'function' ? source.subscribe(onStoreChange) : () => {}),
          () => source?.getSnapshot?.().entries ?? CLAIMED_ECHO_EMPTY,
          () => source?.getSnapshot?.().entries ?? CLAIMED_ECHO_EMPTY
        )
        useSyncExternalStore(
          (onStoreChange) => (typeof session?.subscribe === 'function' ? session.subscribe(onStoreChange) : () => {}),
          () => snapshotLocalRequestIds(session),
          () => CLAIMED_ECHO_EMPTY
        )
        const chatSource = chatSourceFor(claimedSessionId)
        const chatSnapshot = useSyncExternalStore(
          (onStoreChange) => (typeof chatSource?.subscribe === 'function' ? chatSource.subscribe(onStoreChange) : () => {}),
          () => chatSource?.getSnapshot?.() ?? null,
          () => null
        )
        const visible = echo.visibleClaimedMessages(node?.data?.messages, entries, {
          localRequestIds: rememberedLocalRequests,
          matches: claimedEchoNodeMatches(chatSnapshot)
        })
        if (!Array.isArray(visible) || visible.length === 0) return null
        return h('div', { className: 'dshClaimedEcho' }, visible.map((message, index) => {
          const prepared = { text: message.text, attachments: [], extraBlocks: [] }
          const slotted = typeof renderFactorySlot === 'function'
            ? renderFactorySlot('conversation.chat.user.content', { content: prepared, interactive: false })
            : null
          return h('div', { className: 'dshClaimedEchoStack', key: message.id || String(index) },
            slotted || h('div', { className: 'dshClaimedEchoBubble' }, message.text))
        }))
      }
      const registerTarget = (target) => ctx.uiConversation.events.register({
        kind: `claimed-echo-${target}`,
        target: 'chat',
        match: (event) => {
          if (event?.type !== 'agent/inbox/spliced') return null
          const data = event.data
          if (data == null || data.target !== target) return null
          const removed = data.removedCount ?? 0
          if (!(removed > 0) || data.outcome === 'canceled') return null
          return { id: String(event.seq), role: 'start' }
        },
        start: (_context, match, reader) => {
          try {
            const prior = reader.previous(`inbox-${target}`)
            return { messages: echo.claimedUserMessages(prior?.state?.pending, match.event?.data) }
          } catch {
            return { messages: [] }
          }
        },
        update: (context) => context.state,
        buildViewNode: (context) => {
          const messages = context.state?.messages
          if (!Array.isArray(messages) || messages.length === 0) return null
          return {
            key: context.key,
            kind: 'claimed-echo',
            id: context.id,
            target: 'chat',
            anchorSeq: context.matches?.[0]?.event?.seq ?? 0,
            location: context.start?.location,
            visibility: 'visible',
            groupTree: 'input',
            data: { messages }
          }
        }
      })
      ctx.effect(() => {
        const stops = [
          registerTarget('next-step'),
          registerTarget('next-turn'),
          ctx.slots.inject('conversation.chat.node', () => ctx.slots.register({
            name: 'conversation.chat.node',
            key: 'claimed-echo',
            inject: (sessionId) => ({ claimedSessionId: sessionId })
          }, ClaimedEchoView))
        ]
        let style
        if (typeof document !== 'undefined') {
          style = document.createElement('style')
          style.dataset.plugin = 'dsh-desktop-enterprise'
          style.dataset.pluginCss = 'dsh-claimed-echo'
          style.textContent = CLAIMED_ECHO_CSS
          document.head.appendChild(style)
        }
        return () => {
          for (const stop of stops) if (typeof stop === 'function') stop()
          style?.remove()
        }
      }, 'enterprise: claimed inbox echo')
    }

    // Keep path verification and the platform command on the existing Host Remote.
    function installSessionFolder(ctx) {
      const directory = id => {
        const list = ctx.sessions.list.getSnapshot()
        const session = list.byId[id]
        if (!session) return
        return [list.projectionsBySession?.[id]?.values?.workingDirectory,
          session.projectionValues?.workingDirectory, session.cwd].find(path => typeof path === 'string' && path)
      }
      return ctx.contextMenus.register({
        id: 'enterprise.sessionFolder', target: 'session', order: 490,
        observe: () => [ctx.sessions.list, ctx.locale],
        resolve: ({ sessionId }) => !directory(sessionId) ? [] : [{
          id: 'openFolder', label: settingsTranslate('openFolder'),
          run: async () => {
            const path = directory(sessionId)
            try {
              if (path && (await ctx.remote.session.openWorkspacePath({ path, action: 'reveal' })).ok) return
            } catch (error) {
              console.warn('[enterprise-session] Folder reveal failed', error?.name)
            }
            window.alert(settingsTranslate('folderFailed'))
          }
        }]
      })
    }

    function apply(ctx) {
      if (typeof ctx.provide === 'function') {
        ctx.provide('enterpriseLauncher', { accountSectionId: ENTERPRISE_SECTION_ID })
        ctx.provide('enterpriseWorkResources', { enabled: true })
      }
      ctx.effect(() => {
        if (typeof ctx.inject !== 'function') return undefined
        return ctx.inject(['uiConversation', 'sessions', 'slots'], installClaimedEcho)
      }, 'enterprise: claimed inbox echo')
      ctx.effect(bindWorkToolChanges, 'enterprise: refresh saved tool availability')
      ctx.effect(bindDesktopSettingsEvents, 'enterprise: desktop settings events')
      ctx.effect(() => {
        const onSection = event => {
          const page = settingsPageFor(event.detail?.id)
          if (page) requestedSettingsPage = page
        }
        const onPage = event => {
          const page = settingsPageFor(event.detail?.page)
          if (page) requestedSettingsPage = page
        }
        window.addEventListener(OPEN_SETTINGS_SECTION_EVENT, onSection)
        window.addEventListener('dtt:open-settings-page', onPage)
        return () => {
          window.removeEventListener(OPEN_SETTINGS_SECTION_EVENT, onSection)
          window.removeEventListener('dtt:open-settings-page', onPage)
        }
      }, 'enterprise: requested settings page')
      installStyles()
      installMarketStyles()
      ctx.effect(
        () => ctx.locale.register(NS, { zh, en }),
        'dsh-desktop-enterprise: copy dictionaries'
      )
      ctx.effect(() => ctx.locale.register(SAFETY_NS, safetyCopy), 'enterprise: content safety translations')
      ctx.effect(() => bindContentSafetyLocale(ctx.locale), 'enterprise: current content safety locale')
      const t = ctx.locale.bind(NS)
      accountTranslate = t
      ctx.effect(() => ctx.locale.register('settings.enterpriseMarket', { zh: marketZh, en: marketEn }), 'enterprise-market: translations')
      marketTranslate = ctx.locale.bind('settings.enterpriseMarket')
      const pricingHints = createPricingHintStore()
      ctx.effect(() => bindEnterpriseModelSync(pricingHints.ingest), 'enterprise: foreground model catalog sync')
      ctx.effect(() => bindModelPricingLabel(ctx.locale, pricingHints), 'enterprise: credit ratio in the Work model picker')
      ctx.effect(() => bindEnterpriseMarketTab(ctx), 'enterprise-market: account-bound plugins tab')
      ctx.effect(() => bindEnterpriseWorkbenchCollection(ctx), 'enterprise-workbench: market collection')
      ctx.effect(() => bindEnterpriseWorkUi(ctx), 'enterprise: Chat and Work composition')
      ctx.effect(() => ctx.inject?.(['connection', 'remote', 'remote.agentPresets', 'desktopOffice', 'desktopPresentation'], scoped => bindEnterpriseWelcomeCases(scoped)), 'enterprise-welcome: example tasks')
      ctx.slots.inject('settings.section', () => ctx.slots.register({
        name: 'settings.section',
        id: ENTERPRISE_SECTION_ID,
        order: -10,
        label: () => t('nav'),
        children: { 'desktop.account.usage': { kind: 'single', scope: 'root' } },
        inject: () => ({ t })
      }, EnterpriseSection))

      ctx.effect(
        () => ctx.locale.register(DESKTOP_SETTINGS_NS, DESKTOP_SETTINGS_COPY),
        'enterprise: settings copy'
      )
      const settingsT = ctx.locale.bind(DESKTOP_SETTINGS_NS)
      settingsTranslate = settingsT
      if (window.dshDesktopEnterprise && !window.dshDesktop?.openInFinder) {
        ctx.inject?.(['contextMenus', 'sessions', 'remote', 'remote.session', 'locale'], installSessionFolder)
      }

      ctx.effect(() => {
        const style = document.createElement('style')
        style.dataset.plugin = 'dsh-desktop-enterprise'
        style.dataset.pluginCss = 'dsh-desktop-enterprise-settings'
        const update = () => {
          const css = DESKTOP_UI_CSS + productHintsCss(settingsT)
          if (style.textContent !== css) style.textContent = css
        }
        update()
        const unsubscribe = ctx.locale.subscribe?.(update)
        document.head.appendChild(style)
        return () => { unsubscribe?.(); style.remove() }
      }, 'enterprise: desktop UI styles')

      const registerSlot = (scope, name, id, Component, extra = {}) => {
        return scope.slots.inject(name, () => {
          try {
            if (scope.slots.entries?.(name)?.some(entry => entry.options?.id === id)) {
              return undefined
            }
            return scope.slots.register({
              name,
              id,
              locale: DESKTOP_SETTINGS_NS,
              ...extra,
              inject: () => ({ t: settingsT })
            }, Component)
          } catch {
            return undefined
          }
        })
      }

      registerSlot(ctx, 'desktop.account.usage', 'desktop-usage', Usage, { priority: 10 })
      registerSlot(ctx, 'settings.launcher', 'desktop-account-menu', SidebarAccountLauncher)
      registerSlot(ctx, 'settings.workspace.account', 'desktop-workspace-account-menu', WorkspaceAccountLauncher)
      registerSlot(ctx, 'settings.controls', 'desktop-settings-controls', SettingsControlsLayout)
      ctx.slots.inject('shell.overlay', () => ctx.slots.register({ name: 'shell.overlay', id: 'desktop-dtt-overlays', locale: DESKTOP_SETTINGS_NS }, DesktopOverlaysHost))
      registerSlot(ctx, 'plugins.controls', 'desktop-plugin-controls', PanelControlsLayout)
      registerSlot(ctx, 'schedule.controls', 'desktop-schedule-controls', PanelControlsLayout)
      registerSlot(ctx, 'settings.general.layout', 'desktop-general-cards', GeneralLayout)
      registerSlot(ctx, 'settings.actions.layout', 'desktop-settings-actions', SettingsActionsLayout)
      registerSlot(ctx, 'settings.navigation', 'desktop-nav-glyphs', SettingsNavigation)
      const hasDesktopSettings = Boolean(desktopSettingsCapability('settingsInfo') || desktopSettingsCapability('settingsAction'))
      if (hasDesktopSettings) registerSlot(ctx, 'settings.section', 'desktop-about', About, {
        order: 90,
        label: () => settingsT('about')
      })

      if (typeof ctx.slots?.entries === 'function') {
        ctx.slots.inject('settings.section.icon', () => ctx.slots.register({
          name: 'settings.section.icon',
          id: ENTERPRISE_SECTION_ID,
          inject: () => ({})
        }, ({ size }) => h(IconUserOutlineMedium, { size: size || 18 })))

        if (hasDesktopSettings) ctx.slots.inject('settings.section.icon', () => ctx.slots.register({
          name: 'settings.section.icon',
          id: 'desktop-about',
          inject: () => ({})
        }, ({ size }) => h(IconInfoOutlineMedium, { size: size || 18 })))

        ctx.slots.inject('settings.section.icon', () => ctx.slots.register({
          name: 'settings.section.icon',
          id: 'desktop-ai-access',
          inject: () => ({})
        }, ({ size }) => h(IconApiOutlineMedium, { size: size || 18 })))
      }

      ctx.effect(() => {
        let disposed = false, disposeEntry, revision = 0
        const sync = (state) => {
          revision++
          const allowed = state?.connected && state?.navigation?.settings?.aiAccess === true
          if (allowed && !disposeEntry) {
            disposeEntry = registerSlot(ctx, 'settings.section', 'desktop-ai-access', AiAccess, {
              order: 80,
              label: () => settingsT('ai')
            })
          }
          if (!allowed) {
            disposeEntry?.()
            disposeEntry = undefined
          }
        }
        const unsubscribe = window.dshEnterpriseChat?.subscribe(sync)
        const request = revision
        void window.dshEnterpriseChat?.state().then((state) => {
          if (!disposed && request === revision) sync(state)
        }).catch(() => {})
        return () => {
          disposed = true
          unsubscribe?.()
          disposeEntry?.()
        }
      }, 'enterprise: account capabilities')

    }

    exports.apply = apply
    exports.inject = inject
    return module.exports
  }
})
