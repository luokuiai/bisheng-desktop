# Desktop 外壳组件

三个组件由 Desktop 维护，通过现有 `/desktop-workspace` 静态资源流程发布。保留 ESM JavaScript 是为了直接复用既有静态模块加载协议；不另建前端应用或 Agent runtime。

| 文件 | 返回的组件 | 负责内容 |
| --- | --- | --- |
| `desktop-navigation.js` | `DesktopNavigation` | 左侧图标栏、展开目录、品牌和账号／Safe Mode 占位 |
| `desktop-titlebar.js` | `DesktopTitlebar` | 顶部 title 区域、折叠按钮、模板返回动作和工具栏插槽 |
| `desktop-content.js` | `DesktopContent` | 右侧 Work、Chat、工作区、远程模块及模式切换的布局出口 |

组件通过 `createDesktopNavigation(React, { Tooltip, Icon })`、`createDesktopTitlebar(React, { Icon })`、`createDesktopContent(React)` 创建，使用宿主已有的 React 实例。工厂在装配时创建一次，不能在每次 render 中重新创建组件类型。

## 状态与动作

`workspace-chrome.js` 仍负责导航快照、目标列表、折叠状态、快捷键、标题栏拖动区测量及订阅清理。它创建并组合 Navigation 和 Titlebar，不再内联这两个区域的渲染实现。

`client.js` 的 `DesktopModes` 仍负责 Work/Chat 显示条件、原生网页视图位置、模态可见性和对应 observer 的清理。它通过 props 将节点、ref 和动作传给 Content，不将 IPC 或导航状态机移进展示组件。

| 组件 | 主要输入 |
| --- | --- |
| Navigation | `compact`、`directoryId`、`destinations`、`activeId`、`t`、`navigate`、`openRemote`、`railRef`、`navRef` |
| Titlebar | `headerRef`、`scene`、`compact`、`toggle`、`toggleRef`、`directoryId`、`path`、`navigate`、`sessionToolbar`、`t` |
| Content | `work`、`resizeHandle`、`workSeat`、`workVisible`、`rightbarWidth`、`workspace`；`chat/remote/modePicker` 各自的节点与 `seat` ref；`leading/overlay/header` 装配出口 |

Navigation 的目标条目通过 `open` 或 owner 的导航动作激活；企业菜单授权仍来自现有 navigation 服务。Titlebar 的 actions、右栏及会话工具栏 DOM 占位保持稳定，外部贡献项不因路由变化而重新挂载。

Content 是展示组件；`work` 只渲染一次，隐藏时保留挂载，Work/Chat 切换不会清空草稿。Work 正文和右侧 inspector 沿用原网格／subgrid 结构与拖拽柄，不新增 DOM 包装改变 fixed 弹层坐标。

## 加载与诊断

Navigation 与 Titlebar 由 `workspace-chrome.js` 的相对 ESM import 加载。Content 由 `DesktopModeSeat` 使用 Suspense 载入；就绪前只显示现有本地化加载状态，不提前挂载 Work。载入完成后才挂载 `DesktopModes`，确保 presentation effect 首次读取的 refs 已有对应 DOM。

加载失败保留原始异常，并记录 `[desktop-shell] Loading content component failed`，交由现有错误边界和恢复入口处理。组件没有独立的恢复数据或 Profile。

`data-desktop-shell-navigation`、`data-desktop-shell-titlebar`、`data-desktop-shell-content` 是各区域的稳定验收标记；原有 class、id、slot 标记和层级保持，避免破坏宿主 CSS、焦点恢复与 WebContentsView 几何边界。

## 验证

行为回归：`test/desktop-shell.test.mjs`、`test/workspace-chrome.test.mjs`、`test/desktop-modes-ui.test.mjs`、`test/desktop-settings-view.test.mjs`。发布资源覆盖：`test/workspace-assets.test.mjs`。JS 静态模块不在现有 TypeScript typecheck 覆盖范围内，需语法检查、行为测试和真实 Electron 验收。

本次未引入 Xel；以后可独立替换三个组件内部的基础控件，但继续保留这些 owner 接口和宿主边界。

当前验证：11 个相关测试文件共 269 项通过；两个现有 TypeScript 检查通过；workspace 资源重新构建成功。macOS 完整开发应用核对三个模块的实际 HTTP 响应与源码一致，并验证导航展开／折叠、唯一可交互导航列、唯一 Safe Mode 占位和 Work／标题栏插槽节点保留。结果见 `artifacts/owned-plugin-manager/result.json`。未执行完整仓库回归、Windows 原生和正式安装包验收。
