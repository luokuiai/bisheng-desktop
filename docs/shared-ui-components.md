# 公共 UI 组件清单

本清单覆盖 `dsh-client-ui` 源码仓库和 Desktop 的 `packages/dsh-desktop-client-ui/workspace`，按当前源码、导出入口和实际构建入口核对。范围是前端 UI；不把 Electron 服务、Profile 管理或后端 Remote 当作视觉组件。

“公共”分三种：包入口已导出的组件、同一源码树中复用的组件、通过 slot 或宿主适配接口复用的组件。三者不是同一个发布承诺。文件存在或有演示页面，也不表示已经在完整应用中接入。

## 1. 总体分布

| 层次 | 当前源码归属 | 复用方式 | 当前状态 |
| --- | --- | --- | --- |
| Harness 基础控件与内容展示 | `dsh-client-ui/packages/client/ui-primitives` | 包根入口导出，使用宿主 React 与 `--dsw-*` token | 公共入口已存在；迁移源码尚未整体替换应用依赖 |
| Desktop 视觉基础控件 | `workspace/components/base`、`foundations` | 源码 import；随 workspace 入口打包 | 已在 Desktop 代码树内复用，尚未迁入 `dsh-client-ui` |
| 跨页面控件适配 | `workspace/settings-controls.tsx`、`chat-controls.tsx` 等 | 构建入口导出，通过宿主模块桥和 slot 注入 | Desktop 运行中使用；插件管理页已接入这套控件 |
| 布局与业务组合组件 | `ui-layout`、`ui-sidebar`、`ui-settings-*`、`ui-conversation` 等 | owner props、controller 和 slot | 多数是领域内部组件，不是可任意独立 import 的基础库 |
| 展示与模板组件 | `workspace/components/application`、`app` | 页面源码或演示目录复用 | 部分进入产品流程，部分仅演示；须逐项确认数据来源 |

Desktop 两个重要入口：[workspace 源码](../packages/dsh-desktop-client-ui/workspace)、[构建脚本](../scripts/prepare-desktop-workspace.mjs)。UI 包公共出口以 [ui-primitives/src/index.ts](../../dsh-client-ui/packages/client/ui-primitives/src/index.ts) 为准。跨仓库链接假设 `dsh-client-ui` 与 Desktop checkout 同级。

## 2. Harness 已导出的公共组件

以下名称来自 `@deepseek-ai/dsh-client-ui-primitives` 的根导出，均在 UI 源码仓库 `packages/client/ui-primitives/src/` 下。它们可以作为跨插件共享的基础能力；不要从其他业务插件的客户端实现中转引。

| 分类 | 组件 | 用途／主要源码 |
| --- | --- | --- |
| 按钮与标签 | `Button`、`Pill`、`Tag` | 操作、胶囊标记、状态标签；对应同名 TSX |
| 表单输入 | `Input`、`InlineEditor`、`Checkbox`、`Switch` | 文本、行内编辑、勾选和开关 |
| 分段与页签 | `SegmentedControl`、`SegmentedTabs` | 互斥选项和页签 |
| 菜单 | `Menu`、`MenuItemButton`、`MenuSurface`、`MenuGroup` | 菜单状态、条目、表面和分组 |
| 提示与悬浮预览 | `Tooltip`、`HoverCard`、`HoverCardGroup` | 提示、延时预览及组内共享行为 |
| 弹窗与确认 | `Modal`、`RiskConfirmation`、`ImageLightbox` | 通用模态、危险操作确认、图片预览 |
| 反馈与展开 | `Toast`、`StateDot`、`ConnectionIndicator`、`TextShimmer`、`DisclosureRow` | 提示、运行／连接状态、加载文字、折叠行 |
| 通用设置表单 | `SettingsForm`、`SettingsSecretField`、`SettingsValueField` | 表单布局、敏感字段和值字段；`settings-form/` |
| 路径、引用与快捷键 | `PathLabel`、`UserTextRun`、`ReferenceChip`、`ShortcutKeys` | 路径标签、用户正文、引用与快捷键展示 |
| 文件和引用图标 | `FileTypeIcon`、`ReferenceIconRegular/Medium`、`LinkIconRegular/Medium` | 文件类型、工具／技能引用和链接类型 |
| 品牌与图形资源 | `FishLogo`、`BrandWordmark`、`PermissionIcon*`、`PluginArtwork*`、`GuideArtwork*`、`Icon*` | 原有品牌、权限、插件插图和图标；不代表 Desktop 必须使用上游品牌 |
| Markdown 与代码 | `MarkdownText`、`MarkdownDelegateProvider`、`CodeBlock`、`JsonBlock`、`CommandText` | 富文本、代码与链接处理扩展 |
| 结构化内容 | `JsonTree`、`TerminalBlock`、`ReadBlock`、`DiffBlock`、`SearchBlock`、`WebBlock` | JSON、终端输出、文件读取、差异、搜索和网页结果 |

配套公共逻辑也在同一出口：`useModalLayer`、`closeTopModal`、`isBehindModal`、`useAnchoredPosition`、`useAnchoredMaxHeight`、`useDismissOnOutsidePointer`、`observeStickyMenuGroups`、`observeComposition`、`focusWithoutRing`、`pointerModality`、`useCodeHighlighter`、`writeClipboard`、`fileSizeText`、`relativeTime`、`rankByName` 等。

`SettingsFormModel`、`settingsNumberField`、`settingsTextField` 属于共享表单模型与字段构造器，不是 React 视觉组件。`ui-slots`、`ui-renderer`、`ui-theme` 则分别提供插槽契约、组件装配和主题基础，不能当成 Button 一类的原子控件。

## 3. Desktop 内部复用的基础组件

下表路径均相对 [workspace/components/base](../packages/dsh-desktop-client-ui/workspace/components/base)。这些是当前真实源码出口，但没有独立 npm 公共包。迁移时保留其键盘、焦点、portal、disabled 等行为，不能只复制外观。

| 分类 | 当前导出组件 | 源码 |
| --- | --- | --- |
| 按钮 | `Button`、`ButtonLink` | `buttons/button.tsx` |
| 图标／链接／关闭按钮 | `IconButton`、`IconLinkButton`、`LinkButton`、`CloseButton` | `buttons/` |
| 输入与字段 | `Input`、`InputBase`、`TextField`、`Label`、`HintText` | `input/` |
| 多行输入 | `Textarea`、`TextareaBase` | `textarea/textarea.tsx` |
| 引用输入 | `TokenInput` | `token-input/token-input.tsx`；配套编辑、匹配和撤销逻辑在同目录 |
| 选择器 | `Select`、`SelectItem` | `select/select.tsx` |
| 开关与勾选 | `Switch`、`SwitchTrack`、`Checkbox`、`CheckboxGlyph` | `switch/`、`checkbox/`；Track/Glyph 是内部可复用子部件 |
| 单选 | `RadioGroup`、`Radio`、`RadioDot` | `radio/radio.tsx` |
| 分段 | `SegmentedControl`、`SegmentedControlItem` | `segmented-control/segmented-control.tsx` |
| 页签 | `Tabs`、`TabList`、`Tab`、`TabPanel`、`PillTabList`、`PillTab` | `tabs/` |
| 下拉菜单 | `Dropdown`、`DropdownTrigger`、`DropdownPopover`、`DropdownGroup`、`DropdownItem`、`DropdownDivider` | `dropdown/dropdown.tsx` |
| 提示 | `Tooltip`、`TooltipTrigger` | `tooltip/tooltip.tsx` |
| 模态 | `ModalTrigger`、`Modal`、`ModalDialog`、`ModalHeader`、`ModalBody`、`ModalFooter`、`AlertDialog` | `modal/modal.tsx` |
| 受控 portal 弹窗 | `PortalDialog` | `modal/portal-dialog.tsx` |
| 日期 | `DatePicker` | `date-picker/date-picker.tsx`；`shared.tsx` 为日期内部部件 |
| 文件上传 | `FileUpload` | `file-upload/file-upload.tsx` |
| 表格 | `Table`、`TableHeader`、`TableColumn`、`TableBody`、`TableRow`、`TableCell` | `table/table.tsx` |
| 分页与面包屑 | `Pagination`、`Breadcrumb`、`BreadcrumbItem` | `pagination/`、`breadcrumb/` |
| 头像 | `Avatar` | `avatar/avatar.tsx` |
| 标签与计数 | `Chip`、`Counter`、`StatusDot` | `badges/` |
| 加载与键盘标记 | `Spinner`、`SpinnerGlyph`、`Kbd` | `spinner/`、`kbd/` |

[foundations](../packages/dsh-desktop-client-ui/workspace/components/foundations) 中还包括 `DirectionProvider/useDirection`、`ScrollFade/useScrollFade`、`Chevron*` 和模板文案上下文。`TemplateCopyProvider` 等用于现有演示和模板文案，不应直接替代 Harness 的正式 locale 服务。

两套基础控件中已有同名或近似能力：Button、Input、Switch、Checkbox、分段控件、Tabs、Menu、Tooltip、Modal、状态点等。目前 API、样式和依赖并不相同，不能仅因名字相同就直接互换。统一应从消费者契约和适配层着手，避免新增第三套控件。

## 4. 已供多个页面消费的适配入口

| 入口 | 可复用内容 | 当前使用边界 |
| --- | --- | --- |
| [settings-controls.tsx](../packages/dsh-desktop-client-ui/workspace/settings-controls.tsx) | `settingsControls.Select/Switch/Input/Button/PluginButton/StatusFilter/CloseButton/Tabs` | 将 Desktop 基础控件转换为 settings、plugins、schedule 所需 props；不是独立组件库 |
| [chat-controls.tsx](../packages/dsh-desktop-client-ui/workspace/chat-controls.tsx) | `ChatNewSession`、`ChatSegment`、`ChatSearch`、`ChatThinking`、`ChatComposerLoader`，以及 `HeroAgents`、`MultiAgentNavIcon` | 新会话、聊天／工作切换、搜索、思考状态和输入动效 |
| [work-model-picker.tsx](../packages/dsh-desktop-client-ui/workspace/work-model-picker.tsx) | `WorkModelPicker` | 将真实模型目录与选择动作适配到视觉 `ModelPicker` |
| [usage-profile.tsx](../packages/dsh-desktop-client-ui/workspace/usage-profile.tsx) | `AiProfileCard`、`TokensChartCard`、`ContributionGridSurface`、`contributionCellPresentation` | 账号和用量展示；数据与授权继续由宿主提供 |
| [pages.tsx](../packages/dsh-desktop-client-ui/workspace/pages.tsx)、`chat-sidebar.tsx` | `WorkspacePages`、`ChatSidebar` | 页面承载与侧栏组件；依赖宿主上下文，不能视为无状态基础控件 |

真正的 runtime 导出必须同时核对构建入口。当前 workspace 构建包含 `pages.tsx`、`settings-controls.tsx`、`chat-controls.tsx`、`usage-profile.tsx`、`work-model-picker.tsx`；目录中的其他 TSX 并非自动成为运行时公开模块。

## 5. 可以继续沉淀的业务组合组件

| 组合能力 | 当前源码 | 复用／迁移判断 |
| --- | --- | --- |
| 应用布局与右栏 | UI：`ui-layout/src/client/AppFrame.tsx`；Desktop：`DesktopModes` | UI 布局源码已移植，完整应用仍使用原布局包；需要保持 Work 单次挂载 |
| 左侧导航与折叠 | UI：`ui-sidebar/src/client/SidebarRoot.tsx`；Desktop：`PrimaryNavigation`、`ChatSidebarContent`、`ChatSidebar` | 结构接缝已移植；Desktop 菜单渲染、品牌和排序仍待迁 |
| 工作区和会话列表 | UI：`ui-workspace`；Desktop：`SharedCollection` | 有跨模式复用价值，但须保留真实会话动作和筛选，不复制会话状态机 |
| 设置外壳 | UI：`ui-settings-general/src/client/SettingsRoot.tsx` | `SettingsPanel` 已迁，控件、导航、动作、退场契约已补；尚未整体切入应用 |
| 设置行与表单 | UI：`ui-settings`、primitives `settings-form/`；Desktop：`application/settings/` | 可共享行布局、字段和按钮；不合并各功能的配置写入服务 |
| 插件管理 | UI：`ui-plugin-manager/src/client/PluginManagerPage.tsx`、`plugin-controls.tsx` | 已切入当前隔离开发应用；仍为完整管理页和局部控件适配，不是通用列表组件 |
| 插件设置页签与库存 | UI：`ui-settings-plugins`、`ui-settings-plugin-inventory` | 已源码移植，尚未随管理页一并切换 |
| 输入框与引用菜单 | UI：`ui-conversation`、`ui-input-trigger`；Desktop：`application/composer-panel/`、`base/token-input/` | 原子输入、视觉框架和会话 controller 分属不同层，后续按契约组合 |
| 附件卡片与队列 | UI：`ui-attachment/src/FileCard.tsx`；Desktop：`application/composer-panel/composer-attachments.tsx` | 展示可沉淀；上传、重试、打开文件仍需 owner 回调 |
| 模型与权限选择 | UI：`ui-model-selection`、`ui-permission-presets`；Desktop：`ModelPicker` | 视觉可共享，目录、路由、权限确认与写入保持原服务归属 |
| 消息、日志与运行反馈 | UI：`ui-chat`、`ui-tool`、`ui-trajectory`；Desktop：`AgentThinking`、`AgentProgress`、`AgentLog`、`ComposerLoader` | 运行反馈可沉淀为展示组件；不将演示任务数据当作真实运行投影 |
| 问询、通知与卡片 | UI：`ui-user-questions`；Desktop：`Questionnaire`、notification-center、ai-profile、charts | 属于候选组合能力；应先核对实际消费者，不能直接把整页模板定义为公共 API |

UI 业务包优先通过已有 slot 使用，而不是直接依赖其内部 TSX。例如 `FileCard.tsx` 存在于源码中，但 attachment 包根入口是 Host 插件的 `apply()`，不是 `FileCard` 的统一组件出口。

## 6. 左侧菜单的具体拆分

Desktop 外壳已新增三个独立展示组件：`DesktopNavigation`、`DesktopTitlebar`、`DesktopContent`，源码和输入接口见 [desktop-shell 组件说明](../packages/dsh-desktop-client-ui/workspace/static/desktop-shell/README.md)。`workspace-chrome.js` 与 `DesktopModes` 继续负责组装、状态和原生视图接缝。

左侧菜单的公共候选应包括：侧栏容器、宽窄栏布局、导航条目、选中态、折叠按钮、搜索框、新会话按钮、账号触发器和菜单表面。

当前 UI 源码已提供 `sidebar.content`、`sidebar.primaryNavigation`、`sidebar.quickSwitcher`、`sidebar.panellist`、`sidebar.workspaces`、`sidebar.settings` 等接缝；实际菜单的 `PrimaryNavigation` 仍在 Desktop [client.js](../packages/dsh-desktop-client-ui/client.js)，账号入口与菜单仍在 [dsh-desktop-settings/client.js](../packages/dsh-desktop-settings/client.js)。

迁移时，UI 接收导航项目、当前项、宽窄状态、文案和动作回调；Desktop 提供企业能力、可见性策略、原生窗口和真实导航动作。账号凭据、Electron IPC 与企业网页视图不进入公共视觉组件。

## 7. 已有组件目录与后续顺序

Desktop 已有 [ComponentDirectory](../packages/dsh-desktop-client-ui/workspace/components/workspace/component-directory.tsx) 和 [catalog.ts](../packages/dsh-desktop-client-ui/workspace/components/workspace/catalog.ts)。当前 catalog 有 **18 个注册项**，聚焦对话、输入、代理活动和多代理展示；这是演示目录条目数，不是全部基础组件数量，也不是正式公共 API 数量。`/components`、`/lab`、`/charts`、`/icons` 等页面由 `WorkspacePages` 承载；是否在当前产品导航可达还受宿主配置影响。

建议后续按以下顺序统一：

1. 明确基础控件及 `settingsControls` 的唯一视觉来源，先统一 Button、Input、Select、Switch、Tabs、Modal、Menu、Tooltip 的消费者契约。
2. 迁移侧栏容器、导航项、搜索、新会话和账号菜单的展示层，把宿主能力通过 props/slot 留在 Desktop。
3. 统一设置行、插件卡片、空态、错误态、加载态及确认弹窗，再处理输入框、模型选择器和附件组合。
4. 按实际复用需求选择日志、进度、通知和图表；保留演示模板的明确边界，不将全部 application 目录直接打成公共运行时包。

清单中的候选项不代表都已迁移。Desktop 外壳的 Navigation、Titlebar、Content 已独立提取并接回实际应用，其他源码迁移和验收状态以 UI 仓库 `DESKTOP-PORTS.md` 与本仓库 [UI 迁移记录](ui-package-migration.md) 为准。
