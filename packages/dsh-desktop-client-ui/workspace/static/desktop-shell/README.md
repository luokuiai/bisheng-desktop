# Desktop 外壳组件

已接入 `bisheng-desktop` 的左侧导航、顶部 title 区域和右侧内容区。组件由 Desktop 维护，沿用现有 ESM 静态资源加载协议与宿主 React，不另建前端应用。

| 文件 | 组件 | 主要输入与职责 |
| --- | --- | --- |
| `desktop-navigation.js` | `DesktopNavigation` | `compact`、`destinations`、`activeId`、导航动作和 DOM refs；渲染宽窄导航、当前产品深浅 Logo、账号与 Safe Mode 占位 |
| `desktop-titlebar.js` | `DesktopTitlebar` | `scene`、`path`、折叠动作、DOM refs、`sessionToolbar`；渲染 caption 工具区及贡献插槽 |
| `desktop-content.js` | `DesktopContent` | `work`、`resizeHandle`、`workVisible`、`rightbarWidth`、workspace、remote/chat 节点与 refs；渲染右侧区域，Work 保持一次挂载 |

通过 `createDesktopNavigation(React, { Tooltip, Icon })`、`createDesktopTitlebar(React, { Icon })`、`createDesktopContent(React)` 创建组件。工厂在装配时创建一次，不在每次 render 中创建新组件类型。

`workspace-chrome.js` 负责 navigation 快照、权限过滤后的目标、折叠状态、快捷键和标题栏拖动区测量，并组合 Navigation/Titlebar。`client.js` 的 `DesktopModes` 保留页面状态与原生 WebContentsView 展示协议，向 Content 传入节点和动作。Electron IPC、企业身份、配置持久化仍由原有宿主服务负责。

Navigation/Titlebar 通过相对 ESM import 加载；Content 通过 Suspense 加载，组件就绪前不挂载 Work。失败保留原始异常和 `[desktop-shell] Loading content component failed` 阶段日志，进入既有 renderer 恢复边界。已保留原有 class/id、标题栏插槽 DOM 及 Work 网格／subgrid，避免改变焦点恢复与原生视图坐标。

`scripts/prepare-desktop-workspace.mjs` 递归发布 static 目录，现有 dev/build/package 准备流程会包含这些模块，无需新的 runtime 依赖或锁文件变更。

回归：`test/desktop-shell.test.mjs`、`test/workspace-chrome.test.mjs`、`test/desktop-modes-ui.test.mjs`、`test/desktop-account-presentation.test.mjs`，及既有设置、资源与会话测试。新的 JS 模块不属于 TypeScript typecheck 的覆盖范围，还需语法、行为和真实 Electron 验收。

## 原项目接入验证

三个组件已应用到 `bisheng-desktop` 的 `update/2026-12-06` 工作分支；保留该分支现有 TanTan-AI 品牌、深浅 Logo 和其他页面更新。未合入其他 UI 迁移改动，未改正式依赖和锁文件。

实际执行了 workspace 资源构建及两项现有 TypeScript 检查。11 个相关／扩展测试文件运行 269 项：10 个文件全部通过；`workspace-conversation.test.mjs` 中 16 项通过，运行状态计时清理用例整组运行时得到额外一个 timer，单独运行该用例通过。没有改变此会话测试及其计时断言，不能据此报告整组回归全通过。

macOS 完整应用使用独立临时 userData 和端口启动，验证三个实际 HTTP 模块与当前源码哈希一致、导航切换、单一 Work 占位、标题栏插槽保留和产品 Logo；结果与截图保存于 `artifacts/desktop-shell/`。Windows 原生和正式安装包尚未验收。

提交前补跑完整 Vitest：375 个文件中 358 个通过、13 个失败、4 个跳过；3893 项中 3855 项通过、33 项失败、5 项跳过。失败包括安装目录 `.DS_Store` 被当作包、补丁检查／Harness／PPT 超时、命令过滤接口与断言不一致、图标／发布文案、VM 缺少 `clearTimeout`、排程控件，以及 Python 缺少 `contextlib.chdir`。本次没有把这些不同模块的问题合并进组件拆分改动；完整回归仍非全绿。

本地验收入口（仅开发用 loopback 调试端口）：

```bash
BISHENG_DEV_USER_DATA="<temporary-directory>/ui-shell-main-check" \
BISHENG_DEV_PORT_OFFSET=81 \
node scripts/run-desktop-development.mjs dev --remoteDebuggingPort 45370
```

在应用已加载后运行 `node scripts/verify-desktop-shell.mjs`。常规 dev/build 仍使用既有命令，独立组件随 workspace 资源准备流程自动发布。
