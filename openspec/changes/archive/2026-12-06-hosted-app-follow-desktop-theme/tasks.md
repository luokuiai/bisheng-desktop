# Tasks

## 1. 主题投递脚本

- [x] 1.1 在 `src/main/enterprise/chat-module-theme.ts` 新增 `hostedAppThemeScript(theme)`，只设置 `documentElement.dataset.dshHostTheme` 并派发 `dsh:appearance` 事件，不设置 `html.dark`、不注入样式；验证新增单元断言覆盖浅色/深色输出且不包含 `MODULE_THEME_CSS` 或 `palette`
- [x] 1.2 确认现有 `moduleThemeScript`、`MODULE_THEME_CSS` 与模块页用例不受影响；验证 `npm test -- test/enterprise-chat-view.test.ts` 中模块页主题用例通过
- [x] 1.3 投递脚本同时标记 `documentElement.dataset.dshHost = 'desktop'`，让应用区分嵌入与浏览器单独打开；验证 `test/chat-module-theme.test.ts` 断言覆盖该标记且仍不注入样式

## 2. 托管应用分支

- [x] 2.1 修改 `HostedAppView.applyTheme`：`kind === 'knowledge-file'` 保持原逻辑，`kind === 'app'` 只执行 `hostedAppThemeScript` 且按主题值去重；验证 `test/enterprise-chat-view.test.ts` 新增应用投递用例通过
- [x] 2.2 在 `did-finish-load` 后必定投递并清除应用摘要，在 `present()` 可见时投递且同主题跳过；验证新用例覆盖首次打开、桌面主题切换后的下一次呈现、重复呈现不重复投递
- [x] 2.3 覆盖失败与隔离：投递失败只记录日志、不改应用状态；`ownsRequest` 与凭据注入断言保持通过；验证相关用例通过
- [x] 2.4 回归知识文件预览：`insertCSS(MODULE_THEME_CSS)` 与 `moduleThemeScript` 调用次数和参数保持原样；验证现有预览主题用例通过

## 3. 验证

- [x] 3.1 运行 `npm run typecheck` 与 `npm test -- test/enterprise-chat-view.test.ts` 并通过
- [ ] 3.2 真实桌面联调两个简报应用并记录证据：桌面深色/浅色进入、会话内切换后应用跟随、应用手动切换后桌面再切不覆盖且无提示、关闭重开后重新对齐

## Workflow follow-up

- 应用侧变更分别位于 `bs-apps/bid-briefing` 与 `bs-apps/transport-intel-briefing` 各自的 OpenSpec 根，三份变更一起验收。
