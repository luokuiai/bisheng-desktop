# Patch 与 Plugin 规范

适用于 DSH Desktop 对 Harness 的宿主定制，以及为这些定制维护的第三方补丁。本文是跨目录规则的唯一维护位置；包加载和补丁重放的具体要求分别见 `packages/AGENTS.md`、`patches/AGENTS.md`。preload 能否直接改页面 DOM 的判定见 `src/preload/AGENTS.md`，不在本文重复。

### Work 用户询问面板的标题边距

会话标题对齐仅匹配 `.wSkVaW_header`，不能按 `header[class*="_header"]` 扩大到询问面板。询问面板通过上游 `data-question-key` 标记限定局部样式，标题左右留 20px，右上角操作间隔 8px，关闭按钮使用 28px 圆形触达区域。沿用 Harness 的问题、草稿、折叠、回答和关闭流程。回归见 `test/workspace-conversation.test.mjs`；`scripts/verify-work-question-panel.mjs` 用实际 QuestionFlow 验证深浅色、窄窗口及选择、提交、折叠和关闭。

### Chat 登录前说明（2026-10-26）

`createChatNavigation` 管理未登录的 Chat 选择意图，以 `signInPromptOpen` 呈现原生 Harness Modal；显式登录操作打开既有 `enterprise-account` 设置区，关闭操作保留当前 Work。连接状态通过轮询或宿主订阅变为已登录时，清除提示；登录成功导航沿用既有账号状态同步。弹窗使用原生焦点、Esc 与遮罩行为，说明和按钮通过 `desktop.chatWork` 的中英文词典提供。账号页继续由企业插件拥有，新增说明随登录前/授权中/登录后状态切换。

### 首次引导与原生 Chat 的展示归属（2026-10-26）

引导使用 body portal 展示，并通过 `#root.inert` 管理宿主背景的交互。Chat 使用独立的 Electron `WebContentsView`，因此内容贡献项同时读取这一原生 DOM 状态：主界面 inert 时向宿主发送 `visible: false`，恢复后重新计算 Chat / 设置页的展示状态与原有坐标。引导在 layout effect 建立该边界；内容贡献项首次挂载读取现值，随后仅观察 root 的 inert 属性，卸载时释放 observer。设置、审批和账号弹窗继续沿用各自的可见状态。

该修改直接调整自有插件，复用 Harness Modal 和现有宿主 presentation IPC。引导保存失败时保留前景与重试入口，成功后释放边界；跳转模型设置时 Chat 继续保持隐藏。行为回归见 `test/desktop-modes-ui.test.mjs`，覆盖启动顺序、尺寸变化、确认成功/失败、设置交接、返回用户与卸载清理。

### 输入候选菜单的滚动归属（2026-10-21）

Harness 0.2.0-rc.2 的 `dsh-client-ui-input-trigger` 将 pointer hover 与 keyboard move 归入同一个 highlight，原视图对每次变化调用 `scrollIntoView`。鼠标悬停底部部分可见的候选时会推动列表，调用还可能滚动外层会话容器。修复直接在 reducer 的 highlight 上记录可选的 `origin`，悬停更新高亮，键盘导航按候选与列表的可见边界调整该列表的 `scrollTop`。初始候选仍按边界检查，菜单的原有高度计算、主题、溢出渐隐和滚轮行为保持。

变更在依赖安装时由 patch-package 重放，类型声明同步；行为回归见 `test/input-trigger-scroll.test.mjs`，覆盖部分可见行悬停、手动滚动后的结果刷新、键盘循环及鼠标转键盘操作。上游提供同等输入来源区分与列表内滚动后删除本地兼容变更，并保留行为回归。此修复只影响原生 Work 候选菜单，网页 Chat 使用自己的菜单实现。

### Work 输入区动效与菜单外观（Harness 0.2.1-rc.2）

`conversation.input.decoration` 是会话作用域的单占用插槽，位于原生编辑器的胶囊内。它接收 `InputBar` 已订阅的运行状态，工作界面用 Board UI 的 `ComposerLoader` 绘制边缘流光。装饰层不接收指针或键盘输入。Todo 面板保持现有投影、收起状态和进度文案，通过保留折叠内容的 DOM 支持双向展开动画，收起时隐藏可访问树中的列表。动效参考插件仓库 `develop` 的代码工作台。

`conversation.chat.runningStatus` 是会话作用域的单占用插槽，只在会话运行期间挂载。它从 `RunningStatus` 接收格式化后的实际用时和上游默认内容，保留上游的计时、停止清理与无障碍通知。桌面仅在 `/chat` 的原生工作界面挂载 Board UI 的 `AgentThinking`，资源未就绪及其他界面使用默认内容。减少动态效果时保留静态状态提示。上游提供等价渲染接缝后可移除此插槽补丁。

Work 输入框从 52px 起随草稿增长。草稿手动换行或在单行布局下自动折行时，编辑区铺开，添加和发送按钮移到框内底部的独立一行。通过添加按钮打开的菜单及其子页跟随按钮，优先向下展开，按实际可用空间限制菜单高度。已有对话的输入框与消息列同宽。编辑区超过 8 个显示行时内部滚动。输入框和流光轨迹均使用固定 24px 圆角，宿主在装饰子树覆盖 Harness 的圆角形状变量，使裁剪轮廓和 Board UI 的 SVG 轨迹一致。`scripts/verify-composer-menu-bounds.mjs` 使用实际主题样式验证长草稿的滚动、菜单与按钮的距离和流光边界。

Work 已有会话的普通对话输入区以会话正文为定位基准，不再跟随消息滚动区的 sticky 布局。消息区使用 Harness 已发布的 `--dsh-composer-height` 保留等高空间，输入区仍在原 DOM 层级，待办投影、滚动策略和菜单保持原有归属。新会话、轨迹和询问覆盖层沿用原布局。`scripts/verify-work-composer-dock.mjs` 在 Electron 中验证旧待办、长消息、新待办、回到底部和布局切换。

Word、Excel 和 PPT 通过 `conversation.input.accessory` 显示已选模板。插件标记缩略图边框，Work 胶囊将该边框宽度限制为 56px，使 16:9 预览能放进输入区的 36px 内容高度。Electron 回归覆盖选中、移除和多行输入。

`conversation.input.model.picker` 是会话作用域的单占用插槽。Work 从宿主已有 `/desktop-workspace` 资源加载 `luokuiai/luokuiai-ui` 的 `main` 提交 `602bde4` 中移植的 Board UI `ModelPicker`，使用原组件的服务商图标栏、模型单选列表、搜索和推理等级弹层。弹层标题使用本地化的「模型选择」，含当前模型的辅助说明用于触发按钮。模型目录和推理等级由原生 `ModelSelect` 注入，推理滑块在操作结束时提交所选等级。企业模型沿用账号页的 `服务商 / 模型` 展示约定，在第一个带空格的分隔符处分组，保留模型名内部的路径。无服务商前缀的条目归入「企业模型」。Work 按 Agent Team 的 `local-` 路由前缀与 `default` / `CLI default` 目录条目识别并隐藏 CLI 代理路由。选择动作提交原生目录的路由和模型 ID。其他界面使用上游选择器。Work 仅在原目录没有 CLI 代理路由时允许使用上游选择器作为回退。上游提供等价的选择器接缝后移除此处 slot 补丁。行为回归见 `test/workspace-conversation.test.mjs`。

权限、工作区和预设菜单继续由各自的上游组件管理。会话与工作区行菜单在 AI 对话中向侧栏内展开，移出时保持定位，仍支持选中项、点击外部或按 Esc 关闭。工作区视图选项沿用原分组、排序、筛选动作，以局部样式标记共享 Board UI 的菜单外观。改动在客户端模块执行阶段生效，复用现有资源入口和 React 实例。上游能配置对应菜单行为与样式，或提供 Todo 展开行为后，可移除相应补丁。相关回归位于 `test/workspace-conversation.test.mjs`、`test/desktop-modes-ui.test.mjs` 与 `test/workspace-chrome.test.mjs`。

### 原生语言同步（Harness 0.2.0-rc.2，2026-10-20）

直接消费上游 `dsh-client-locale` 的 `__DSH_LOCALE__.read()/onChange(active)` 接口，不新增补丁、插件或语言偏好副本。preload 只暴露读取系统语言与上报活动语言两项能力；main 复用可信主窗口与主 frame 校验，并仅接受 `zh` / `en`。初始化返回系统语言顺序与 `preference: null`，持久偏好由 Harness 已有 configForms 从当前 Profile 提供；Client 初始化后立即上报解析值，后续通过上游 locale/change 上报。main 在内存保留该值供手机桥及原生文案使用，尚未激活 Client 的启动/恢复页面保留现有回退。此改动不参与 Profile 组合、包解析或客户端加载图。

手机桌面配对页的已认证 `/desktop/status` 响应携带当前语言，页面沿用现有轮询检测变化并重新请求 HTML；连接模式切换期间延后刷新，不重建手机桥、隧道、配对 token 或 PIN。旧客户端忽略新增响应字段。原账号菜单继续由官方 slot 和 Harness locale 控制；preload 仅同步未加载账号插件时的既有手机按钮，不新增 DOM 入口。网页自身语言机制不受影响。

### Work 助手身份

`dsh-desktop-client-ui` 的服务端入口通过 `system-prompt/assemble` 将 Work 会话的默认身份段落替换为 LUOKUI-AI 的身份与能力说明。身份提示要求模型用自己的措辞直接说明产品身份，即使用户根据工具、技能或知识库的前缀追问身份也是如此。标准预设中包含模型 ID 的默认开场替换为能力描述。开发说明中的框架与界面名称替换为桌面运行时及 LUOKUI-AI 界面，保留实际路径、URL 和操作说明。对应的上下文快照使用宿主名称，使 `refreshContext` 在发送时继续使用本步骤组装的内容。普通 Profile 和 Safe Mode 共用该宿主入口。企业「聊天」的身份由网页后端管理。回归见 `test/assistant-identity.test.mjs` 和 `test/assistant-identity-runtime.test.ts`，覆盖身份提示的组装以及模型推理和答复的持久化。

### Work 工具消息的名称与模型身份（Harness 0.2.1-rc.2，2026-10-27）

桌面工具引用通过发送前的账号可用性校验后，序列化为 `[Selected tool: mcp__bisheng__bisheng_tool_<id>; label: "名称"]`。`label` 使用 JSON 字符串编码，消息持久化保留名称快照与模型需要的工具身份；连接身份继续仅参与发送前校验。名称要求为有内容的单行文本。

宿主插件通过 `uiConversation.userText.register` 注册纯同步解析规则，通过 `conversation.user.text.node` 的 `desktop-tool` keyed slot 呈现名称与现有工具图标。该注册独立于工具菜单和 Skills 服务，历史展示直接读取正文中的名称。旧版 `[Selected tool: <id>]` 记录显示本地化“已选工具”；缺失的历史名称保持未知，账号目录变化仅影响之后的新选择。异常引用保留原始文字，名称作为 React 文本节点处理。模型上下文与存储原文保持工具身份，已有权限和审批继续由发送、执行边界控制。

扩展复用当前 Harness 的公开接口。规则、slot、语言和样式均由插件生命周期管理。回归使用已安装 Harness 的提交、文本评估和渲染实现，覆盖名称持久化、正文修改重发、旧消息、多个引用、特殊字符与卸载重装。

### 嵌入页面的窗口级模态展示（2026-10-28）

页面 body portal 的模态状态由 presentation preload 汇总，经当前账号、主 frame、origin 与 pathname 校验传给 `EnterpriseChatView`。弹窗期间子视图覆盖窗口，`#root` 保留内容区坐标，透明背景保留原生侧栏与页面原色，网页弹窗组件统一决定展示样式。关闭最后一个 portal 后恢复内容区；多层弹窗及退场动画共用该生命周期。设置内容页继续采用宿主设置容器范围。

这是原生窗口展示接缝：Harness slot 位于另一个 renderer。preload 只观察 portal 与 root 的背景隔离属性，按动画帧汇总变化；隐藏时暂停，卸载时释放。语义为普通浮层的 popover 保持原范围。知识空间旧展示入口触发同一个汇总状态刷新。验证入口为 `test/enterprise-modal.test.mjs`、`test/enterprise-chat-view.test.ts` 和跨平台 `scripts/verify-enterprise-modal.mjs`。

### ds-bot 侧栏的聊天视图定位

ds-bot 0.3.9 在 Bot 模式折叠 Harness 侧栏，并把自己的固定侧栏挂到 `body`。桌面 UI 只能从该版本的 `.bt-leftcol[data-left]` 读取其布局，因为 Harness 的侧栏尺寸服务只报告原生侧栏。企业 Chat 在展开或窄栏时按侧栏宽度定位，在抽屉打开时让出原生视图。挂载、卸载及模式变化通过直接子节点和属性变化重算，拖动通过尺寸观察重算。回归入口为 `test/desktop-modes-ui.test.mjs`。ds-bot 或 Harness 暴露实际占位后使用该契约。

macOS 上，桌面 UI 读取 ds-bot 0.3.10 在 `sidebar.workspaces` 当前贡献项上提供的侧栏状态和动作。按钮和配置的侧栏快捷键切换 `open` 与 `rail`，旧 `hidden` 偏好迁移为 `rail`。宽度不足时借用 Bot 自有抽屉。窄栏保留原插件渲染的 Bot 图标和操作。普通窗口把开关放在系统红绿灯旁，并隐藏标题栏的新会话按钮。全屏把开关放在侧栏顶部。插件卸载或未提供这一接口时，由原侧栏提供开关。

窄栏通过插件已有的 `.bt-rail-top` 按「返回、新建、搜索」排列顶部操作，新建和搜索调用同一贡献项中的 `openNewChat` 和 `openPalette`。顶部操作实际挂载后隐藏底部重复的新建按钮。工作区行菜单的对齐由 `dsh-client-ui-workspace@0.2.1-rc.2` 的补丁设为末端，使菜单从触发按钮向侧栏内部展开。该版本没有用于配置工作区行菜单对齐的 slot。上游提供相同对齐行为后可移除该补丁段。

新版工作区的标题栏按钮及侧栏快捷键在 Bot 路由上继续切换桌面主导航的图标栏和完整目录。Team 会话栏仍由插件管理。macOS 上的标题栏浮层高于 Team 侧栏延伸到标题栏的背景。

macOS 小窗口下的旧版外壳规则原本会隐藏 Harness 会话列，并把页面标题的左侧留给标题栏开关。工作区路由使用自己的会话栏和固定标题栏，这些规则只保留给经典 Agent 界面，避免窄卡片里出现空白列和标题偏移。折叠导航只放大图标和品牌标记，按钮尺寸与展开目录的文字行宽保持不变。嵌入式应用目录在窄视口仍保持标题与搜索同一行，不套用移动端的上下堆叠。工作区账号菜单属于宿主 DOM，打开时用当前企业页面快照作为遮罩，不再收窄原生视图，关闭后恢复原视图。

### Bot 的主菜单入口

经典 Agent 模式的「Bot」由桌面 UI 插件通过现有 `sidebar.primaryNavigation` 渲染。插件读取 ds-bot 0.3.9 注册在 `sidebar.footer.action` 的 `bot-return`，沿用其 `surface` 快照及 `setSurface('bot')`。主菜单渲染入口时，通过列表插槽的优先级接管同 ID 的页脚位置。入口卸载时释放页脚占位，缺少兼容注册时保留插件自己的页脚。升级 ds-bot 或 Harness 时重跑 `test/desktop-modes-ui.test.mjs` 的菜单与页脚回归，并用对应企业插件验证实际切换。ds-bot 提供正式的模式切换接缝后迁移。

Bot 模式通过 `shell.overlay` 在可见的 `.bt-side-top > .bt-brand` 或 `.bt-rail-top` 内挂载宿主返回按钮，沿用侧栏留白，进入 `setSurface('agent')`。0.3.9 的账号菜单没有单项 ID，适配按 `.bt-account-menu`、切换图标和 DS Bot 词典的标签识别唯一按钮。顶部返回存在时临时隐藏并禁用旧项，同时收起它前面的分隔线。原账号菜单的键盘处理会跳过禁用项。卸载或失配时恢复原状态。升级时连同 Windows 标题栏、窄栏和键盘路径一起验证，等 DS Bot 提供正式导航接缝后移除这段 DOM 兼容代码。

识别到 0.3.9 的原始标题后，展开的侧栏在「返回」右侧显示宿主标题，并用局部样式隐藏原始标题。标题与主菜单共用「Bot」文案。标题结构变化时保留插件标题。

经典 Agent 的工作区分组读取 `bot-return` 所携带的 roster 工作区 ID，并向 Harness 宿主验证 `$DSH_HOME/bot/workspace` 的原生路径和登记 ID。两者一致时，通过 Harness 0.2.1-rc.2 的 `sidebar.workspaces.collection.projects` 可选工作区 ID 参数省略该组。会话归属及已有排序数据继续参与计算，搜索和平铺仍使用原列表。子工作区提升一层显示。路径链接到普通项目、DS Bot 使用自定义团队目录或查询失败时，沿用原分组。回归入口为 `test/desktop-ds-bot-workspace.test.mjs` 和 `test/session-search-recovery.test.mjs`。Harness 提供同等渲染参数后移除本地补丁增量。

AI 对话的工作区分组与输入区选择器读取同一份 Harness 工作区目录，包括已登记的 DS Bot 工作区。侧栏以工作区为单位展示，当前可见会话为空时也保留分组。空白会话和仅归档视图沿用 Harness 原有的筛选规则，工作台仍可按显式可见性设置筛选自己的侧栏。回归见 `test/session-search-recovery.test.mjs`。

### 安全模式管理页的原生视图展示（2026-10-29）

安全模式 preload 已通过 `html[data-dsh-safe-mode-page]` 声明管理页占用内容区。桌面内容贡献项读取当前属性并仅观察该属性变化，通过现有 presentation IPC 隐藏背景 Chat 子视图；关闭管理页后按当前模式恢复。远程设置仍作为前景内容展示，`#root.inert` 继续管理宿主模态边界。观察器随贡献项卸载释放。该修复直接修改自有插件；验证见 `test/desktop-modes-ui.test.mjs` 与 [macOS 原生验证记录](status/safe-mode-panel-20261029.md)。

安全模式提示卡由受信任的 preload 承载，以便在设置插件不可用时仍能管理插件和退出。新版外壳在当前可见的导航栏底部提供 `dsh-workspace-safe-mode-seat`，供原有卡片在宽栏和窄栏之间移动。窄栏以图标保留管理和退出入口，经典布局沿用设置行上方的位置。管理页的左边界保留可操作侧栏，退出继续由现有 IPC 处理。回归覆盖 `test/workspace-chrome.test.mjs` 和 `scripts/verify-safe-mode-locale.mjs`。

### About 弹窗与原生 Chat（2026-10-29）

实际 About 入口通过 `html[data-dsh-about-open]` 声明宿主前景状态，桌面内容贡献项读取现值并观察该属性，将 Chat 和嵌入式设置页交给已有 presentation IPC 管理。关闭时按当前模式与宿主模态状态恢复；观察器和 About 键盘监听分别随组件、文档生命周期释放。主进程在派发 About 前把焦点交给宿主 renderer。该变更属于窗口 UI 接缝，直接修改自有代码并保留当前 IPC 权限边界。验证见 [About 记录](status/about-chat-visibility-20261029.md)。

## 1. 按能力选扩展方式

产品能力和长期维护的桌面表现优先放在宿主代码或插件中；patch 用于修复上游缺陷或补足必要的扩展接缝。插件不能通过隐藏的 DOM 改写、内部方法替换，把实际的上游耦合伪装成无补丁扩展。

| 需求 | 首选位置 | 允许使用 patch 的边界 |
| --- | --- | --- |
| 品牌、颜色、间距等视觉调整 | 宿主 UI 插件的样式，使用公开主题变量或稳定标记 | 上游缺少稳定标记/变量时补最小接缝 |
| 新增面板、按钮或功能入口 | 现有 slot 注册项与宿主服务；不默认走 preload DOM 注入 | 缺少合适挂载位置时补扩展点，不能偷偷借用不相干 slot |
| 改变一个现有操作的位置 | 已有位置配置或可选择注册项的布局能力 | 缺少能力时做最小结构调整，并检查其他注册项是否受影响 |
| 调整上游内部组件布局 | 上游提供的布局配置/扩展 API | 无扩展点时允许局部 React 渲染树补丁，需明确兼容范围 |
| 上游错误、缺失 Remote/API 行为 | 对应上游包的局部缺陷补丁 | 不复制整套组件或 runtime；保留跟随上游修复的退出路径 |
| 文件、进程、窗口和更新能力 | Electron main 的服务及窄 IPC | 不能通过放宽 renderer 权限实现 |

- 先检查目标版本实际发布的 API、slot 和加载产物，不能凭名称猜测可用能力。
- 不为很小的定制创造通用框架，也不为追求“零 patch”复制上游组件或在 preload 中移动 React 管理的 DOM。
- 接缝允许独立存在时，卸载定制插件后保留上游默认行为。若 patch 与插件必须同时加载，应声明依赖，并在缺失时给出可诊断的降级或错误。
- 可复用的扩展点优先设计成可向上游提交的能力；是否提交上游 issue/PR 由用户授权，不自动发送。

## 2. Slot 契约包含布局与生命周期

桌面 `desktop.mode.content` 保持 Work 渲染树挂载一次。工作台把展开的原生 Work 右栏放入扩展区，正文和右栏通过 CSS subgrid 共用外壳的列边界。布局接缝传入 Harness 的右栏宽度和拖拽手柄，经典桌面沿用原有布局。聊天视图由原生 WebContentsView 承载。宿主侧栏的菜单和提示优先放入侧栏可用空间，空间不足时原生视图临时收窄。

桌面设置与消息打开时，主进程将当前可见的企业网页（包含独立应用视图）的画面合成到宿主遮罩下，再隐藏原生视图。备份画面只在宿主隔离上下文中短暂保留，关闭弹窗、文档切换或退出账号时清理。捕获不可用时仍显示弹窗，关闭后恢复原视图。弹窗内的企业设置使用独立的原生视图，复用当前账号的隔离浏览器会话、设置路由白名单与就绪报告。设置加载失败和重试由该视图处理。企业后台网页的路由、滚动和输入状态继续由原文档持有。此调整属于窗口展示阶段，复用既有客户端 slot 和可信主窗口 presentation IPC。

macOS 折叠侧栏的悬浮预览脱离网格。Chat 宿主保留原始内容坐标和尺寸，单独报告左侧覆盖宽度。主进程裁去对应的原生视图区域，保证侧栏可点击，嵌入页面保持原始布局宽度。窗口模式下，原生工作台页面和远程模块都使用置顶布局。宿主管理原生页面的拖动区，远程模块的顶部拖动区由隔离视图自身提供。远程视图贴合导航列右边缘。折叠状态下，隔离视图在标题栏内绘制固定尺寸的导航展开按钮，通过已校验的主 frame 消息通知宿主展开导航。该视图没有可用的 Harness slot。

`dsh-client-ui-primitives@0.2.1-rc.2` 的 `HoverCard` 将预览直接挂在 `body`。直接加载的包可用 `data-dsh-hover-card` 标记识别，但 Harness 已打包副本可能没有这一标记，宿主也识别该版本的 `--dsh-hover-preview-fade` 属性。远程聊天打开时，侧栏旁的工作区预览在原行下方对齐，空间不足时向上翻转，不改变聊天边界。上游提供统一标记和侧栏定位选项后可移除这个兼容处理。

经典 Agent 的窄栏「更多」在远程聊天下使用 Electron 系统菜单。宿主只接收主窗口主 frame 提供的菜单位置和文案，并返回选中的序号。既有导航和排序动作由客户端执行。菜单展示期间不调整原生聊天的位置或宽度。

下列任一变化都应在评审中明确，不能仅以“slot 名称未变”判断兼容：

| 契约维度 | 要保持或解释的内容 |
| --- | --- |
| 声明 | 名称、`kind`（single/list 等）、scope、由谁声明 |
| 数据与上下文 | Props、注入服务、locale、会话及状态来源 |
| 贡献项 | ID、排序、替换/竞争规则，是否允许多个插件共同贡献 |
| 渲染 | 出现条件、挂载次数、所在位置及父容器布局 |
| 可用空间 | 宽度、换行、溢出、定位、层级和键盘焦点顺序 |
| 生命周期 | 会话切换、卸载、重载后的订阅、局部状态和清理 |

- 移动 `renderSlot(...)` 会移动该出口渲染的贡献项集合。只想移动一个按钮时，不得无说明地移动整个 list slot。
- 不删除、重命名、缩窄或改变既有 slot 的用途来容纳 Desktop 私有需求。确需改变公共契约，记录受影响插件、迁移方式和兼容限制；局部能力优先新增语义明确的扩展点。
- 新 slot 要定义用途、kind/scope、Props、容器约束和默认行为，并同步目标包适用的运行时声明与类型声明。声明存在、出口可达、贡献项可见必须分别验证。
- 禁止为了保留旧位置再额外渲染同一份有状态贡献项，造成双挂载、重复订阅或重复副作用。
- 替换既有贡献项仅使用目标版本明确支持的机制；不要猜测 ID 覆盖、优先级或过滤参数的行为。
- `data-dsh-*` 只是样式/定位接缝，不是 slot，也不能代替 slot 的上下文或生命周期契约。自有标记需有明确归属和用途，避免与上游及其他插件冲突。

### Work surface viewport overlays (2026-10-27)

The desktop Work grid uses `isolation: isolate` to keep its stacking boundary while fixed-position Harness overlays retain the viewport as their containing block. The installed Tooltip reads its trigger with `getBoundingClientRect()` and writes viewport coordinates to a fixed bubble. Layout/paint containment on the Work grid added the sidebar and header offsets a second time. The grid and its relative-positioned layout remain the owners of conversation and inspector sizing.

Run `node scripts/verify-session-tooltips.mjs` on a native desktop for the geometry regression. It renders the installed Tooltip implementation and production desktop styles in an isolated Electron profile, covering sidebar widths, inspector visibility, scroll, three zoom factors, top/bottom placement, hover/focus events and dismissal. This is a deterministic browser-layout fixture; real-account native acceptance is a separate gate.

## 3. Plugin 的职责与可卸载性

- 展示、文案、交互和桌面特有业务留在自有模块；与第三方内部实现的兼容逻辑集中在小范围适配层，不散布到多个插件。
- 工作台类第三方插件属于可选贡献项。单个工作台插件导入、激活或渲染失败时，只隔离该插件并保留可诊断信息；不得阻断核心运行时、插件/工作台市场和其他插件。宿主核心项及未声明为工作台的插件仍按各自启动策略处理。
- 注册项、事件订阅、timer、observer、注入样式及异步任务需有明确所有者。遵循 Cordis 的 effect/disposer 机制；不能假设插件只会加载一次。
- 卸载或切换会话后，旧异步结果不得更新新实例；重载后不得重复注册或残留样式。共享资源按引用/所有权处理，不能删除其他插件的资源。
- CSS 限定到自有根节点或明确的宿主接缝；不依赖压缩类名、翻译文字或宽泛的全局选择器。覆盖主题时保留 hover、disabled、focus 等状态。
- 不能为一个插件更改全局 slot registry 的竞争规则、屏蔽其他贡献项或绕过依赖校验。

### Enterprise tool availability synchronization (Harness 0.2.1-rc.2, 2026-10-27)

The identity-owned enterprise browser observes completed HTTP 200 PUT requests to its own `/api/v1/dsh/capabilities/<id>/availability` endpoint. It validates the current browser instance, account generation, request origin and WebContents ID, then sends a payload-free `enterprise-chat:tools-changed` notification to the local renderer. The existing host bridge exposes a disposable listener. The enterprise client invokes the authenticated local tool route with `operation: refresh`; the host rereads the permission-filtered MCP catalog. The observer is removed when the browser session closes, and the client releases its listener and requests on unload. A refresh notification carries no permission decision or tool metadata.

The system-prompt package adds an awaited, scope-filtered `system-prompt/prepare` event before reading providers. The existing `system-prompt/assemble` waterfall runs after collection and therefore cannot provide this freshness boundary. Main Work agents refresh their enterprise catalog at preparation; native tool ordering, PTC presentation and scoped restrictions remain owned by the original providers. Concurrent readers join an existing synchronization and then start a fresh read, so a response captured before a toggle can finish without becoming the next request's catalog. Refresh failure clears stale registrations and warns without rejecting the assembly, keeping non-enterprise conversation flow available; a subsequent request retries on demand.

This extension modifies `dsh-system-prompt@0.2.1-rc.2` runtime and event types through the versioned install replay file. A scope without preparation listeners retains the existing provider and waterfall pipeline. Replace this extension when Harness provides an equivalent awaited provider-preparation boundary. Tests in `enterprise-tool-sync.test.mjs` use the installed AgentLoop, model adapter boundary, ToolRuntime and MCP SDK; browser ownership is covered in `enterprise-chat-view.test.ts`. After `npm run build`, `node scripts/verify-enterprise-tool-save.mjs` exercises the production browser host in native Electron with loopback HTTP saves and renderer IPC. Successful PUT responses each emit one refresh; reads and rejected writes preserve the current catalog. The content-safety integration fixture supplies an empty MCP catalog so its queued Agent requests exercise the new admission boundary. Real-account desktop acceptance remains a separate check.

## 4. Patch 的最小范围与退出路径

- 对样式定制，patch 尽量只补标记/变量；CSS 放自有文件。对结构缺口，patch 只补必要的出口、配置或局部结构；不要把后续业务功能不断堆进编译 bundle。
- 直接修复上游缺陷时允许改其实现；“最小”指职责和影响范围，不按 diff 行数评判。
- 现有补丁无需一次性重写；修改某项定制时评估能否把自有逻辑移出，避免继续扩大耦合。
- 每项新增或实质修改的补丁在 PR 中说明：目标包/版本、解决的问题、现有扩展点为何不足、受影响的 slot/插件、已执行验证、何时可删除。不能只写“优化 UI”。
- 同一版本包的多项修改可以保留在同一个 patch-package 文件中，但评审和测试需能区分各项行为；不要为了文件数量强拆补丁。
- 上游提供等价修复或扩展点后，切换自有实现并移除对应补丁；确认没有重复注入、重复渲染或遗留样式。

## 5. 按影响做组合验证

| 改动 | 最小验证范围 |
| --- | --- |
| 纯 CSS | 实际页面、深浅主题、相关交互状态及窄窗口；检查样式不外溢 |
| Slot 出口、容器或渲染条件 | 无贡献项、单贡献项、多贡献项；已有与测试贡献项并存；尺寸/焦点/重复挂载 |
| 插件注册或副作用 | 加载、卸载、重载，以及相关会话切换/异步过期场景 |
| Patch 与插件共同实现能力 | 干净安装重放、实际加载路径；缺少可选插件时的预期行为 |
| 原生能力或分发行为 | 对应平台及实际安装包流程，按根规范执行 |

测试贡献项应包含长文案或占满容器宽度等情况，以暴露仅有内置按钮时看不到的布局问题。涉及 slot 的变更，应验证数量、位置及事件行为；只检查 patch 字符串或只截图内置组件，不构成兼容验证。

## 6. 示例：设置操作与输入框仪表

PR #357 展示了两种应区别处理的变化：

- “+”背景和间距属于视觉定制，可由最小标记补丁加宿主样式承载。
- 将 `settings.action` 从标题区移到侧栏，会影响整个操作列表。若意图仅移动 `open-document`，应保留其他贡献项的语义，评估独立 footer 出口或目标版本支持的定向布局机制。
- ContextMeter 原本直接渲染；把它挪到 dock 旁边并不自动让它成为 slot。若采用新的位置配置/独立贡献机制，需要先实现相应契约；同时验证原 dock 贡献项的空间和挂载条件。

这些是设计选择示例，不表示所提新扩展 API 已存在。本文是开发与评审约束；当前尚无自动 slot 契约门禁。

### 桌面设置弹窗

`dsh-client-ui-settings-general@0.2.1-rc.2` 的现有补丁为弹窗、遮罩、导航项和标题栏暴露样式标记，并用当前导航项文案显示常规标题。主页账号菜单中的设置和消息由 `dsh-desktop-settings` 应用共同的双栏样式和入场动画。`settings.general.layout` 给已有设置项分组，每项贡献只渲染一次。Harness 设置的焦点、关闭和快捷键继续由 Harness 管理。

`settings.actions.layout` 按贡献 ID 隐藏「打开配置文件」`open-document`，其余标题栏操作仍按原顺序渲染。

普通模式和安全模式的 Desktop 启动配置禁用 `session-log-deepseek` 与 `ui-settings-session-log`。因此旧 Profile 曾启用上传时，官方模型请求也会停止附带 Session Log。启动配置保留用户偏好文件、会话和手动导出能力。此规则在 Profile 组合阶段生效，验证见 `test/host-disabled-plugins.test.ts`。

BoardUI 的设置原型、桌面设置与消息共用 `CloseButton`，用显式 `corner-shape: round` 覆盖 Harness 的全局超椭圆形状。Harness 内置 Modal 由预打包的前端共享模块提供，不开放独立的关闭按钮 slot。`scripts/prepare-reference-icons.mjs` 在固定版本的共享模块中给默认关闭按钮补 `data-dsh-modal-close`，由桌面 `host.css` 应用圆形样式。构建只增加样式标记，保留原有事件和焦点管理。回归见 `test/frontend-reference-icons.test.mjs`，上游提供稳定标记后移除这段投影。

`settings.controls` 是可选的 single/root slot。设置外壳把组件传给当前分区、常规设置项和插件页签，每个功能仍持有选项、校验和写入动作。桌面通过同源 `/desktop-workspace/settings-controls.js` 加载 BoardUI 的下拉框、开关、输入框和按钮。下拉浮层留在设置弹框的焦点边界内，可以越过弹框边缘展开。导航和内容列各自保留圆角与滚动边界。企业账号、模型目录、企业插件市场和 Agent 预设工具栏按需消费同一组控件。Harness 侧接缝由 `0.2.1-rc.2` 版本补丁重放。组件资源随现有工作台资产构建并装入安装包，缺失时使用原控件。这里改的是客户端渲染，不改变普通 Profile 和 Safe Mode 的包解析规则。Harness 提供等价组件覆盖接口后移除对应补丁。回归见 `test/desktop-settings-view.test.mjs`、`test/enterprise-insecure-confirm-view.test.mjs`、`test/model-settings-render.test.mjs`、`test/enterprise-market-view.test.mjs` 和 `test/preset-toolbar.test.mjs`。

内置插件设置不再注册「工作台」页签。此调整仅移除设置入口与对应开关，不改写已有工作台偏好或会话数据；账号连接状态变化后也不重新注册。行为回归见 `test/workbench-settings-visibility.test.mjs`。

插件页签、添加模型和 Agent 预设指南复用 BoardUI Tabs。页签容器保留已访问插件的状态和原有禁用条件。内置生图和插件安装管理使用同一组按钮及开关，生图保留原表单的保存行为，回归见 `test/image-generation-settings-ui.test.mjs`。

独立的插件管理页通过 `dsh-client-ui-plugin-manager@0.2.1-rc.2` 的 `plugins.controls` slot 复用同一套 BoardUI 控件。添加插件及其菜单触发器、刷新和详情操作沿用原有回调、键盘交互及禁用条件，插件包和条目开关继续由管理页维护状态。资源不可用时回退到 Harness 控件。上游开放等价的组件覆盖接口后移除该接缝，行为回归见 `test/plugin-manager-controls.test.mjs`。

工作区内的插件管理页保持页头与列表的自然高度，长列表不压缩页头；标题使用自身行高，按钮保留控件自身高度，不继承页头的百分比高度。标题、刷新和添加操作通过原有 `data-plugin-panel` 与 `data-window-drag` 标记吸附在滚动区域顶部，并使用主题底色遮住下方滚动卡片。这是宿主样式调整，不改变插件管理、安装或加载协议。`node scripts/verify-plugin-manager-scroll.mjs` 使用已安装的页面与生产样式，在隔离 Electron Profile 中验证空列表、长列表、深浅主题、窄窗口、标题位置、按钮点击和实验性插件返回操作，同时覆盖 Board UI 与回退控件；Windows 样式分支在 macOS Chromium 中覆盖，Windows 原生窗口仍需单独验收。

插件详情页的标题区在 macOS 可拖动窗口。Board UI 开关在可见的外层标签上使用 Harness 的 `data-window-drag-recall`，让整个开关轨道都能接收点击。详情页回归覆盖开关的拖拽排除标记、企业插件启停回调与受控状态更新。

自动化任务管理页通过 `dsh-client-ui-schedule@0.2.1-rc.2` 声明的 `schedule.controls` 单占用根插槽，复用桌面 Board UI 按钮和单选分段控件。状态筛选由 Harness 管理，插槽接收本地化选项、当前值和变更回调。Windows 和 macOS 共用知识空间样式的分段控件。页头和空态新建、重试及详情操作继续调用原有逻辑。缺少桌面控件时由 Harness 渲染原按钮。接缝限于任务管理页的客户端渲染，沿用现有资源和插件加载路径。上游提供等价覆盖接口后可移除此补丁。回归见 `test/schedule-controls.test.mjs`。

设置与消息在进场和退场使用 BoardUI 的 300ms 缩放、淡入淡出与模糊曲线，遵循减少动态效果偏好。退场期间保留当前分区和焦点边界，停止弹窗内容交互并撤回原生视图，动画结束后才恢复背景。AI 接入和消息的原生视图在进场动画结束或取消后读取实际坐标。常规页隐藏 `current-version`，复用 Harness 外观卡片及其主题偏好，桌面通过常规项标记约束卡片的列宽和高度。回归见 `test/desktop-settings-view.test.mjs`。Harness 提供等价生命周期接缝后移除对应补丁。

### Agent preset configuration tooltips (Harness 0.2.1-rc.2, 2026-10-27)

The preset configuration button renders the existing Harness `Tooltip` with `portal: true`, top placement and end alignment. The bubble belongs to the body overlay layer and uses the primitive's viewport fitting, theme tokens and hover/focus lifecycle. The previous absolutely positioned `data-tip` pseudo-element belonged to the card inside the settings scroll container, which clipped the English label at the right edge. Its attribute and CSS rules are removed together.

The button keeps its accessible name, configuration action and viewer focus-return reference. The roster, settings slots, import/export and preset selection retain their existing ownership. The installed agent-preset renderer owns this button and exposes no tooltip configuration slot, so the direct component change is recorded in its existing versioned install replay file. Remove this change when Harness provides equivalent portal rendering for this action.

Agent 预设工具栏只提供本地导入，版本补丁不再添加 Awesome preset 外链入口。上游提供可配置的导入工具栏后可移除对应结构补丁。`test/preset-toolbar.test.mjs` 覆盖中英文界面、Board UI 与回退控件的导入动作和搜索。

`node scripts/verify-agent-settings-tooltips.mjs` renders the installed section and Tooltip in an isolated native Electron window. It covers English/Chinese, light/dark theme tokens, two window widths, three zoom levels, scroll, hover/focus, click dispatch, dismissal and unmount cleanup. Remote data and unrelated dialogs use fixture stubs; real-account desktop acceptance remains a separate check.

## Chat / Work 接缝（Harness 0.2.0-rc.2）

`dsh-client-ui-layout` 声明 root/single 的 `desktop.mode.content`，owner 为 `work: ReactNode`、`columns: string`、`resizeHandle: ReactNode`。位置只覆盖第二、三列；贡献项占据这两列并保持 Work 挂载一次。默认 fallback 使用原内容和 frame 坐标的拖拽柄；桌面贡献项使用内容区域坐标的拖拽柄。左侧原生 SidebarRoot 始终挂载。

`dsh-client-ui-workspace` 声明 root/single 的 `sidebar.workspaces.collection`，由 WorkspaceBrowser 内的 SessionTree、FlatList 和 SearchResults 呈现。owner 提供 `mode: projects | flat | search`、`query`、`archivedOnly`、`projects(active): ReactNode` 和只读 `items`。每项包含 id、updatedAt、pinned、blank、`render(active): ReactNode`。项目视图的 items 来自原生 deriveFlat 对未分组 sessionIds 的投影，项目成员与归档过滤继续由 Harness 拥有；原生 renderer 保持行菜单、状态及选择行为。默认 fallback 保持原项目树、单列表或搜索结果。

WorkspaceBrowser 向 SessionTree、FlatList、SearchResults 完整传递同一个 `renderSlot`，搜索结果和结果行沿用宿主集合及行扩展协议。`test/session-search-recovery.test.mjs` 运行已安装组件，覆盖原生 fallback、桌面合并集合、两种分组，以及输入、打开结果、清空、Escape、延迟返回和请求失败；`node scripts/verify-session-search.mjs` 在隔离 Electron 窗口运行同一组件流程。

桌面贡献项将云端历史与上述本地 items 按来源命名空间和更新时间组合，项目节点独立呈现在最近之前。Chat 模式通过 active=false 清除本地选中态；会话行直接呈现标题与时间，来源继续由数据与导航控制。云端搜索匹配已加载的标题；归档专用视图仅呈现有归档元数据的本地记录。`sidebar.history` 已由这个集合接缝替代，SidebarRoot 持续呈现唯一 workspace browser。

`uiWorkspace.registerNavigationHandler(handler)` 为多订阅者的导航接缝，handler 接收 `open | new` 和可选 workspaceId。`new` 返回 true 表示全局新建已由 Chat 接管；`open` 只通知呈现模式，原 Work 导航和工作台 starter/opener 继续处理。本地任务查询、持久化和执行由原 Harness 服务负责。解绑按 Cordis/React 生命周期执行。

`dsh-client-ui-settings-general` 接收 `dsh-desktop:open-settings-section`（detail.id 对应已注册页）及 `dsh-desktop:close-settings`，绑定现有 store actions；发送 `dsh-desktop:settings-visibility`（detail.open 布尔值），设置打开时暂停原生 Chat view 展示，关闭后恢复。事件只控制本地呈现，认证由主进程执行。

主进程仅向可信宿主主 frame 暴露 Chat history(page) 与 open(id)，固定 API 路径、校验页码和标识。使用内存隔离 cookie session；会话打开按本次身份查询到的路径映射执行。身份 generation 改变后丢弃异步响应并清理云端列表、路径和网页存储。远程网页使用独立的展示状态 preload，仅暴露 reportLanding(boolean)，由主进程校验当前视图、主 frame、企业来源、路径和身份代际。

毕昇 `/workspace/?embed=dsh` 在路由跳转前记录本浏览会话的嵌入布局标识，嵌入布局由 React 直接呈现内容。独立网页继续显示自己的聊天导航。该标识参与布局与主题呈现；语言覆盖另要求原生展示桥，见下文“桌面与独立网页的语言隔离”。

上游提供等价内容/历史 slot、导航订阅和设置可见状态 API 后迁移并移除对应兼容扩展。每次变更执行全新 npm ci 重放、模式/导航/身份回归和原生布局检查。

### Chat 文档生命周期与页面内导航（2026-10-16）

企业身份拥有一个远程 Chat 文档；Work/设置切换只改变展示状态，隐藏时保留网页尺寸与背景。贡献项卸载时清理展示，身份代际变化时由主进程清理文档和凭据。首次加载的 dshTheme 查询参数仅携带 dark/light 呈现值。

主进程 open(id) 先从该身份已读取的历史路由映射得到路径，再发送可取消的 dsh:navigate 事件；网页 Root 校验 c、linsight、chat 三种明确路由结构后确认并调用 React Router。宿主以 defaultPrevented 作为页面内导航确认，旧网页沿用完整加载。异步返回检查身份 epoch 和视图所有权。路由事件携带页面路径。网页专用 preload 仅上报欢迎页状态，企业凭据和本地执行 API 由宿主独立持有。

### 首次发送的即时模式收起（2026-10-16）

Work 从 sessions.binding(id).session 订阅当前主视图的 pendingSubmissions、blank、running、awaitingFirstTurn，发送回显到达后立即收起模式选择；会话切换和卸载释放旧订阅。ChatView 使用自己的乐观消息状态在 layout effect 上报欢迎页状态，KeepAlive 页面只在路由匹配时上报。主进程经受限 preload 接收布尔值，向可信宿主推送快照，旧轮询响应按 revision 丢弃。轮询继续刷新历史及连接兜底，首次发送的模式收起由实时状态驱动。新会话恢复选择；发送拒绝后的可见状态与实际消息列表一致。

### 统一桌面导航（2026-10-19）

基于 bisheng-work/V1.2.0 e9f2063 与 Harness 0.2.0-rc.2。sidebar.primaryNavigation single/root 接缝位于原生新会话、quickSwitcher 之后，传递 wide、startSession、panels、selectPanel、renderPanelIcon、expandSidebar 与 renderAction。新会话及快捷键由 Harness 持续渲染一次；无贡献项时使用原生面板列表。renderAction 复用 PanelRow 的展示组件、Tooltip、主题、焦点及展开状态。桌面贡献项将全部企业入口和本地面板收进 Harness Menu，折叠状态打开菜单时展开原生侧栏。嵌入网页边界取内容区域与侧栏右边界的交集，并订阅两者尺寸变化，保留原生侧栏操作区域。sidebar.workspaces.title single/root 仅提供 flat 状态，默认仍使用 Harness 文案；桌面使用项目/所有会话标题。上游提供同等接缝后迁移。

企业网页在 MainLayout 中上报实际可见菜单（权限、预览开关、名称、顺序和选中项均由网页决定）。远程 preload 仅上报展示数据；主进程校验视图、主 frame、企业来源、当前路径和身份代际，逐项校验菜单 ID 与固定路由。宿主 openPage 只接受当前账号已上报的菜单 ID。身份切换清空菜单及页面状态。网页的路由和主题桥接覆盖整个 MainLayout，功能页复用现有页面。Work 本地项目与会话继续由 Harness 管理。

### 收起侧栏后的原生操作区（2026-10-23）

macOS 收起侧栏后，Harness 将展开与新会话控件挂载到既有 `[data-shell-leading]` 操作区。普通 Chat 的模式选择器在进入会话后释放顶部空间，原生 WebContentsView 若仍占据该区域，会盖住 DOM 控件，CSS z-index 无法修复。桌面内容贡献项因此在操作区与 Chat 顶部重叠时，按实际操作区右边界为 Chat 留出左侧空间，保持原有顶部坐标与内容高度，避免标题另起一行；展开侧栏、操作区卸载后恢复完整内容宽度。WebContentsView 为矩形边界，此留白作用于整个嵌入视图，而非仅标题文字。沿用原有按钮、slot 和快捷键，不新增上游补丁或另一份操作控件。

仅观察内容贡献项的直接 frame 子节点/收起属性及操作区尺寸变化，不观察流式正文；卸载时释放 observer。设置页的独立 bounds 不受影响。行为回归在 `test/desktop-modes-ui.test.mjs`，覆盖活动会话收起、展开后恢复和卸载清理；真实 Electron 的点击与视图遮挡仍需独立验收。

### 模块页深浅色与加载超时（2026-10-19）

毕昇客户端的 ThemeProvider 把 `<html>` 固定为 `light`，而 `@bisheng/ui` 的 tokens.css 已定义完整 `.dark` 变量块。宿主因此接管模块页的深色：`src/main/enterprise/chat-module-theme.ts` 的 `moduleThemeScript` 在每次呈现、完整加载和页面内路由变化后向嵌入文档执行，写 `dshHostTheme` 与 `data-dsh-page`、派发 `dsh:appearance`，并且仅当路径匹配 `MODULE_ROUTE_PATTERN`（knowledge / channel / apps / skills / square，与宿主导航可达的模块一致）且宿主为深色时给 `<html>` 加 `dark` 与 `dsh-module-dark`。脚本在页内安装一次性 MutationObserver 守卫，在 ThemeProvider 挂载后重写 `light` 时重新断言；守卫只撤销宿主自己加过的 `dark`（`owned` 标记），不碰网页在聊天路由上自行维护的 `html.dark`，否则两边互相覆盖会把网页主线程卡死。聊天路由不加 `dark`，继续使用网页的 `data-dsh-chat-theme`。

脚本同时在宿主为深色时给任意路由的 `<html>` 加 `dsh-host-dark`：这是工具类覆盖的作用域，聊天路由也适用（参考来源面板、引用标签、来源头像等硬编码白底在网页自行维护的 `html.dark` 下同样需要）；`dsh-module-dark` 仍只标记宿主接管 `html.dark` 的模块页。替换值全部指向 token 变量，若网页未按 `dshTheme` 进入深色，变量解析为浅色值，覆盖不改变观感。

`MODULE_THEME_CSS` 在每次完整加载后由 `insertCSS` 注入：模块页固定规则（`color-scheme`、body/#root 底色、表头、知识空间首页文件夹磁贴反色）以 `html.dsh-module-dark` 为前缀，工具类覆盖以 `html.dsh-host-dark` 为前缀，只覆盖硬编码的浅色工具类。类名清单取自 3006 bundle 与毕昇源码的并集，hex 同时生成大小写两种写法；替换值不手工指定，而是按颜色明度与色度由 `darkDeclaration` 推导到 token 变量（深字→text-1/2、中灰→text-3/4、浅底→bg-page/arco-gray-1..3、浅边→border-base），有彩度的品牌与状态色、本来就深的底色保持不变，带透明度修饰的工具类保留原透明度；每个工具类同时生成 `hover: / focus: / active: / fine-pointer:hover: / group-hover: / data-[state=open]: / has-[[data-state=open]]:` 变体（`VARIANTS`），基础类与各变体分别放入 `:is()` 列表后按变体的选择器形状包裹，背景类的交互变体比静态替换高一级表面 token（`liftSurface`），否则深色下 hover 不可见；`from-* / via-* / to-*` 渐变停色按 Tailwind 3 的自定义属性语义替换（`from-*` 同时重置透明的 `--tw-gradient-to`，`via-*` 保留两端），用于列表底部淡入提问栏的白色蒙版。代码块的 highlight.js token 颜色由 `HLJS_DARK` 提供 GitHub Dark 配色（网页只带浅色调色）；组件以内联 `style` 写死的颜色（灵思执行流调色板与结果卡片）按序列化后的属性值匹配并以 `!important` 覆盖，清单在 `INLINE_STYLE_COLORS`，同样走明度推导；该清单跟随网页源码维护，网页改用 token 后应删除对应项。表头的浅色底来自组件样式而非工具类，按 `thead` / `th` / `[role=columnheader]` 统一给深色底。写死 `#FFF` 停色的任意值渐变（知识广场卡片 `bg-[linear-gradient(...,#FFF_50%,...)]`）按类名子串匹配，替换为 token 渐变；知识空间首页的文件夹磁贴是内联 SVG 配固定粉彩填充，名称用 token 白字压在上面，宿主对该 SVG 做 `invert + hue-rotate` 反色而不改文字。订阅文章阅读区是同源 srcdoc iframe，内部 `background:#fff !important` 且正文带来源站内联颜色，token 覆盖无法到达：脚本对每个可访问的 `iframe[srcdoc]` 文档注入 `FRAME_DARK_CSS`（整页反色、媒体再反色一次、html 底色选在反色后落到页面深色），并在 iframe `load`（切换文章会重建文档）和新 iframe 挂载时重新处理；带 `sandbox` 且无 `allow-same-origin` 的产物预览 frame 不可访问，保持原样。宿主转回浅色时移除 frame 样式。网页为模块页补齐自身深色样式后，应删除本层而不是继续扩充。

嵌入文档的首次加载与页面内导航都经 `loadWithin` 限时 45 秒。平台重新部署期间 `loadURL` 可能永不返回，超时前会把会话钉在 connecting 且不出现重连入口；超时后抛出 `status: 'timeout'`，进入错误态并记 `session_failed status=timeout`，重连可用。

### 桌面与独立网页的语言隔离（2026-10-19）

宿主插件从 Harness locale 服务读取并订阅当前语言，通过 presentation 的可选 `locale: zh | en` 字段交给主进程；缺省时兼容旧调用方。主进程严格校验，在首次/完整加载的 URL 携带 `dshLocale`，并在文档就绪、呈现和页面内路由变化后设置 `data-dsh-host-locale`、派发 `dsh:locale`。设置页隐藏嵌入文档期间仍投递语言，避免导航保留旧文案；投递失败记录 `locale_delivery_failed`。该接缝只影响当前身份的隔离文档，不改变插件/依赖加载链路，也不写用户语言配置。

配套网页只在嵌入状态且存在原生 `dshChatPresentation` 时采用覆盖，映射到既有 `zh-Hans` / `en` 词典。初始化时禁用嵌入实例的 i18next 偏好缓存；运行中更新文档语言和当前实例，保留网页 lang cookie、持久化 lang atom 与独立网页偏好。宿主覆盖可在当前 sessionStorage 保留以支持硬刷新，身份 session 清理时一并释放。网页默认菜单文案切换后沿用现有导航上报；管理员自定义名称保留原文。两端必须配套更新，旧网页不会消费新增语言事件。

### 工作台欢迎区配置与模式过渡（2026-10-20）

`conversation.hero.brand.title` 为 root/single、空 owner 的标题接缝，位于原生 titleGroup 内；无贡献项沿用原生标题和徽标。桌面贡献项读取当前企业文档上报的公开 branding，与现有 mark 接缝共同呈现工作台欢迎语和图标；本地无企业配置时使用毕昇默认欢迎区。branding 只携带欢迎语及图标 enabled/HTTP URL，由导航报告的同源、主 frame、路径、身份代际校验保护，参数有长度和协议边界；身份变化沿用 navigation 清空流程。后台管理仍为构建→工作台既有配置。

`data-dsh-hero-controls` 标记原生 Work 首页控件行，样式由桌面插件拥有。鼠标切入 Work 采用 180ms 从左向右揭示，结束后清除裁切；键盘切换与 reduced-motion 即时呈现。标记不改变控件 slot、布局或挂载次数。上游提供等价标题 slot 和控件标记后迁移并移除本地接缝。

## 账号与用量组合（2026-10-22）

`dsh-desktop-enterprise` 的 `enterprise-account` 设置贡献项声明 `desktop.account.usage`（single/root）。仅登录时在账号资料与安全操作之间渲染一次，owner 提供 `credits`、`creditsLabel`、`creditsHelp` 展示字符串及 `models` ReactNode；用量贡献项将模型区挂载一次，位于热力图之后、存储之前（用量加载/失败时仍呈现模型区），无贡献项时 fallback 同样保留模型列表。容器宽度跟随设置内容区；用量贡献项不得另建弹窗或改变登录流程。`dsh-desktop-settings` 将原用量组件注册到该出口，不再注册独立的用量导航项。无贡献项时账号页仍显示剩余积分；卸载企业插件时用量贡献项随 slot 注入生命周期释放。统计请求、身份代际隔离与取消过期响应继续由原组件管理。

概览 Token/消息数来自用量接口的统计期汇总（不是全生命周期统计），界面显式标注每日桶起止日期。月份、每日用量、Token/消息切换及存储均复用原数据；账号安全与模型授权仍由企业插件拥有。此组合仅使用宿主插件自有出口，不新增第三方 patch，也不改变启动和认证协议。

## V1.2.0 模型授权与积分组合

`conversation/input-before-submit` 保留知识空间引用快照及取消信号；随后模型目录完成撤权恢复和可路由检查，再提交消息。目录恢复与模型名称补丁共同适用于 Harness 0.2.0-rc.2。目录不可用时返回可恢复错误并保留草稿；配置模型名称只用于展示，调用仍使用原稳定路由 ID。上游支持这些行为后删除相应补丁并迁入正式 API。

本次检查同时覆盖知识空间引用、撤权后的默认模型恢复、历史用量名称及企业插件；patch-package 重放、完整测试和构建通过。实际安装版与新后端的联合验收单列在 STATUS 中。

### Model authorization changes (Harness 0.2.0-rc.2, 2026-10-21)

The shared `ModelDirectory` reconciles its durable session selection with each successfully loaded catalog. It retains an available selection; a withdrawn selection switches through `session.selectModel` to the available configured default, then a model from the same provider, then the first available provider. The replacement uses its own reasoning default. Provider discovery failures preserve the saved selection for recovery. Attempts are shared per catalog and selection, and the existing selection generation protects later manual choices and session disposal.

`conversation.input.model` keeps its existing ownership and layout. Its caption uses the advertised name, an actionable selection label, or “暂无可用模型”. The ordinary composer awaits directory recovery before sending; empty and unresolved catalogs return a localized failure through the existing draft/attachment restoration path. Addressed subagents retain their own transport. Cancellation is checked after recovery.

The official DeepSeek catalog uses the request path's credential resolver, so automatic selection considers configured official providers. This reuses the credential discovery fix from PR #60 for V1.1.0.

These changes belong to `dsh-client-ui-model-selection`, `dsh-client-ui-conversation`, and `dsh-llm-deepseek-api-key` at `0.2.0-rc.2`. Existing slots expose rendering contributions; shared selection reconciliation and the composer send boundary live inside the upstream implementations, so these corrections are recorded as replayable dependency changes. Remove the corresponding hunks when Harness supplies equivalent behavior. Regressions: `test/model-revocation.test.mjs`, `test/deepseek-model-credentials.test.mjs`, and `test/deepseek-model-credentials-runtime.test.ts`.

The `0.2.1-rc.2` Conversation patch explicitly injects `remote.session` for the send preflight. Cordis resolves that namespace in the caller's context when the model directory is first created. A plugin can replace the native model picker, so the send path must work before any picker opens. `test/model-revocation.test.mjs` covers that first send through the installed Cordis and Session Remote. Remove the declaration with the custom preflight when Harness provides an equivalent send contract.

桌面普通模式和安全模式通过 `dsh-llm@0.2.1-rc.2` 的注册策略拒绝本地 CLI 使用的 `local-` 路由。模型目录和执行端共用这份注册表。普通模式下，企业模型已授权并完成注册后，`dsh-api-session-controller@0.2.1-rc.2` 从企业插件读取会话默认值，保留仍授权的已配置企业模型，否则使用企业目录的第一个模型。旧会话中的 CLI 路由按当前默认值执行。此策略发生在 Harness 后端，沿用既有 Profile 和依赖解析规则。目录与首条请求的回归见 `test/enterprise-model-sync-runtime.test.ts`。上游提供等价的路由禁用与默认模型策略后移除对应补丁。

The conversation model trigger, menu/search labels, tooltips, and `/model` rows share an enterprise display-name formatter. A missing, blank, or internal-ID display name becomes localized “企业模型 {index}” / “Enterprise model {index}”; configured names remain intact. The catalog and selection requests retain their original IDs. Model-label regression cases cover both locales and distinguish multiple unnamed models.

### Turn usage model labels (Harness 0.2.0-rc.2, 2026-10-21)

`TurnUsagePanel` resolves each recorded provider/model route through the same model catalog that supplies the composer selector. The catalog retains advertised names for the current Host generation, allowing completed turns to keep their labels after authorization changes. Connection reset clears those names and rejects late catalog responses from the previous generation. Missing names use localized copy. Route attribution and token accounting retain their existing values.

The chat package explicitly declares its model-selection client dependency and receives the shared catalog through the existing turn-tail registration. The rendering slot keeps its ownership and layout. The bundled `dsh-client-ui-chat` renderer owns the usage row and exposes no label formatter slot; `dsh-client-ui-model-selection` owns the catalog. Both dependency changes are replayable against `0.2.0-rc.2`, with matching type declarations. Remove these changes when Harness supplies the same label resolution and lifecycle contract.

`test/turn-usage-model-names.test.mjs` renders the actual usage component with React and exercises catalog arrival, authorization withdrawal, multiple routes, localized missing/empty names, connection reset, late responses, and dialog closing. Geometry hooks are fixture stubs. Saved logs that predate this change and reference a model absent from the current connection have no recoverable name; they show the localized fallback.


### 目标指令的知识空间提交（Harness 0.2.1-rc.2，2026-10-23）

Work 知识空间引用在原生输入的 `plain` 和 `claimed` 两个可编辑阶段更新，提交阶段冻结选择。目标属于原生 command claim，复用编辑器提供的引用节点和插入坐标，知识空间选择与目标文本共用同一草稿。

原生 `SessionInputShell.beginSubmit` 通过可选 `beforeCommandSubmit` 在执行 claim 前等待宿主校验；InputHub 把提交时捕获的引用快照、命令名称/参数和取消信号发送到现有 `conversation/input-before-submit` 串行事件。普通消息继续沿用该事件，旧贡献项可忽略新增的可选 command 元数据。失败沿用原生命令错误处理，保留草稿和附件。

宿主知识空间贡献项只对目标创建和编辑提交范围；目标查看、暂停、恢复、清除、缺少编辑内容及其他指令保留已有范围。范围通过企业账号和空间权限校验后才允许目标执行；后续目标轮次复用 session 选择，输入框发送后的清空保持该选择。普通新消息沿用现有明确替换范围的规则。

扩展点放在已有 conversation 兼容文件中，由 patch-package 在安装时重放，运行时声明与事件类型同步。该文件承载原生输入语义，现有 slots 只提供渲染入口，无法覆盖 command 提交边界。上游提供同等 command 提交前扩展点后迁移并移除对应变更。行为验证见 `test/work-knowledge-composer.test.mjs`，包括命令原生提交方法、权限撤销、取消、范围快照和真实工具注册的检索请求。


### 技能菜单的复用图标（Harness 0.2.1-rc.2，2026-10-23）

原生 popupSelect 的 `SelectOption.badgeIcon` 接收 option owner 的装饰图标组件，在名称旁以 inline-flex 垂直居中显示；文字 badge 沿用原有上标容器。技能 owner 复用菜单 `NavigationIcon(id=skills)` 的 SVG 路径，尺寸 12px、颜色继承原生次级文字 token；其他调用方保持既有文字 badge 和可访问名称。此接缝仅扩展原生候选行的渲染数据，不改变列表、搜索、选择或序列化。实现与类型由 commands 兼容文件重放，上游支持等价图标字段后切换并移除该变更。

### 企业来源统一 Plugin Manager（Harness 0.2.1-rc.2）

企业插件的安装、启停、卸载入口经过现有 `pluginManager`；设置页仍使用企业目录和配置接口。Manager 增加可选的 `profileManagedBundleSource` 宿主服务接缝：`accepts(target)`、`listBundles()` 和 `change(request)`。来源操作使用 Manager 的 Profile 操作锁、统一 `ChangeResult` 和 changed 事件；未匹配来源继续走原有 Profile 路径。此接缝不是新的 runtime 或第二个管理器。

企业来源由 `dsh-desktop-enterprise/managed-market.js` 实现。清单身份包含当前账号摘要与企业插件 ID，安装使用只存在于后端的一次性票据；旧账号目标及已消费票据拒绝执行。业务校验在串行队列真正执行时再次核对账号。来源后端保留现有发布快照、`.enterprise-generations` 和实例凭据撤销，加载改用下述 Harness 根组合内存层；不把受在线授权控制的插件写进普通 Profile 的 bundles。离线、撤权和账号切换继续通过现有控制器卸载实例。配置与授权自动收敛属于企业来源职责。

加载阶段：企业插件仍从经校验的企业 generation 读取入口，并以该包解析客户端和 bundle；普通 Profile 不新增企业持久投影，Safe Mode 不加载此来源。实例激活失败保留原始诊断并走已有更新回退。Manager 必须保留来源报告的 `applied`，不能套用普通 Profile 的 `no-hmr`；来源清单不返回目录、配置或凭据。

Harness 收到已连接的企业账号状态时，立即在后台校验市场授权并恢复已启用的插件。账号状态读取不等待插件加载。现有 60 秒轮询继续校验授权和重试，重叠的恢复任务合并。菜单仍由实际激活的插件注册。回归覆盖登录状态触发、并发状态读取、已安装 generation 恢复与账号断开。

企业工作台仍通过 Broker 获取并核验临时 `.tgz`，安装改为 `pluginManager.installBundle`，启停与卸载使用既有 Manager 路径。临时文件保持到整个操作结束，再释放。回移植 upstream V0.13.0 的 `expectedName` / `expectedVersion` / `replace` 接口形态与 verified backend 能力声明：安装后端在发布前校验包身份，Manager 在接受 bundle 前再次核对；不支持或拒绝校验时不得退回普通 pnpm。页面区分已应用、待重启、覆盖、失败及取消，不能把退出码 0 当成激活成功。

升级到 upstream V0.13.0 时，用上游 verified-install 实现替换这部分回移植，保留企业授权来源接缝，除非上游已提供等价的账号范围生命周期 API。不得直接删除企业目录、授权与凭据撤销边界。企业旧 ZIP/npm 包和账号安装记录不迁移格式；本改动统一管理接口，不合并授权存储与普通 Profile 存储。

回归入口：`test/enterprise-plugin-manager.test.mjs` 验证真实 Manager 方法、来源隔离、单次票据、结果语义与 verified backend；`test/enterprise-market.test.ts` 的隔离子进程运行实际 Plugin Manager + Cordis Loader，覆盖安装、启停、坏版本回退及停止。普通 generation 与开关测试保留原契约。真实企业服务、GUI 和 Windows 安装包需另行验收。


### 企业 bundle 的可撤销根组合层（Harness 0.2.1-rc.2）

加载变更覆盖 Profile 组合、后端导入与客户端发现：从已校验的 `.enterprise-generations/<generation>/node_modules/<package>` 读取声明，以该包的 `package.json` URL 为解析基准，通过 Harness 的 `resolvePluginResource` 使用 Node ESM 条件导出解析。普通 Profile 使用此路径；Safe Mode 不提供该接缝。入口解析和内部依赖错误保留原始 cause，控制器继续使用已安装旧版本回退和启停恢复入口。

删除企业 `MarketTree`、独立 group、手工 `packageEntry` 加载和 `createRequire().resolve()`。bundle patches 由标准 `loadOverlayPatches` 读取，插入入口锚定为实际模块 URL，交给 Harness 根 Include；已声明的插件 ID 保持稳定，匿名条目由标准 Loader 分配 ID，重复插入 ID 会明确拒绝，不再随机改写 bundle 身份。patch 的 name 仍是匹配断言。插件直接修改宿主根条目（例如禁用 `compaction-basic`），不再对空树应用补丁。客户端沿用现有 ClientModuleRegistry 的实际模块位置发现机制。

`dsh-client-modules@0.2.1-rc.2` 根据 Loader 解析到的 manifest 所在物理目录合并同一安装的客户端贡献。企业 bundle 可以同时挂载包主入口和子路径入口，它们共享一个 `dsh.client`。逐入口保留启停跟踪，最后一个入口退出时移除客户端模块；不同物理目录中的同名包仍报告来源冲突。该修复只涉及客户端发现，Profile 组合、后端入口和 Safe Mode 解析基准保持原有协议。真实 Loader 回归由 `test/helpers/enterprise-root-smoke.mjs` 覆盖。上游按安装目录识别同一客户端贡献后移除该补丁。

app-boot 增加可选 `profileRuntimeLayers.set/remove` 内存接缝，使用原生 `recomposeCore`、激活审计与回滚。内存层按启用顺序应用在持久 Profile patches 之后，不写 manifest、用户 patch 或 Profile 投影；普通配置重载/HMR 组合保留这些层。移除后使用最新持久层恢复宿主配置，失败不重新添加已撤权层。企业入口自身处于卸载事务时，先撤销凭据并停止自身插件，再排队恢复根配置，避免等待正在等待自己的根事务；排队恢复失败记录日志。

实例 grant 在激活前准备，通过 Cordis 既有 `internal/plugin` 事件绑定到新 fiber context；绝不绑定共享根或可复用 entry context。解绑保留 tombstone，旧实例在新授权后仍不可用。账号、在线授权、Broker、generation 校验和旧版本回退继续由企业适配层负责。

新增子进程行为回归 `test/helpers/enterprise-root-smoke.mjs`，由 `test/enterprise-market.test.ts` 启动：import-only exports、自引用子路径、根替换与恢复、标准客户端 graph/脚本响应、私有依赖、缺少宿主 peer、多个内存层、持久配置重载、坏版本回滚、旧凭据隔离和 owner 卸载。原 isolated Profile/PluginManager 子进程改用真实 root Include；Safe Mode 测试确认不注册内存层。上述不替代浏览器执行挂载、真实企业服务、Windows 和正式安装包验收。

upstream V0.13.0 本身没有企业授权层，合并不会自动替代此接缝。升级时重新验证 app-boot root composition 与 Cordis 事件时序；上游提供等价可撤销层后删除本地补丁并改用官方 API，保留授权与撤权回归。不能保证跨版本无冲突合并。

相关 SDK、community bundle 与 search-market 测试统一改为 root Include fixture；SDK 从同一记录重复挂载改为两个独立记录，另验证重复 ID 被拒绝。缺少服务的断言接受原生激活审计中的 `enterpriseAuth` 诊断，原有搜索选择、用户后续修改和异步清理断言保留。

### 输入框资源图标（Harness 0.2.1-rc.2，2026-10-27）

技能、工具与知识空间的原生引用分别携带 `appearance: skill | tool | folder`，菜单与引用共同使用 `ReferenceIconRegular`。技能与锤子路径来自当前 BISHENG `bisheng-icons@0.2.36` 的 Outlined.Skill / Outlined.Hammer；文件夹复用 Harness 的 FolderClose。图标只承担展示，source、ref、clipboardText、权限校验与模型序列化继续由原 owner 管理。

现有 appearance 协议只有 session/file/folder；本次在原生渲染器、类型与草稿校验枚举中加入 skill/tool，支持保存和恢复。原生节点继续负责整体选中、删除和撤销，布局与主题使用原 ReferenceChip。第三方分发变更通过已有 primitives/conversation 兼容文件记录，并已从恢复的原始文件重放及逐字节比较；上游提供相同类型和图标后迁移至对应发行版，移除本次兼容段并保留行为回归。宿主 ResourceIcon 统一菜单和候选图标，侧边栏导航保留原实现。

回归覆盖菜单插入、真实 ReferenceChip 渲染、草稿持久化、未知枚举拒绝、原 file/session/纯文字草稿兼容及资源序列化。使用局部真实运行时代码的组件验证与完整账号验收分别登记。

实际加载补充：Harness web-frontend 把 primitives 预编译进共享模块，插件 require 与原生引用消费的是该共享模块。`scripts/prepare-reference-icons.mjs` 在安装、开发、构建和测试前从上述唯一图标定义生成对应分支；按公开 `ReferenceIconRegular` 导出定位实现，发现压缩符号并保留内置 session/file/folder 分支，生成区域可重复覆盖。版本或结构变化时构建失败，入口带内容摘要刷新缓存。生成内容留在依赖分发目录，Git 维护生成器和原定义。上游共享前端支持这些类型后一起移除生成步骤。

`dsh-web-frontend@0.2.1-rc.2` 的加载页在语言插件初始化前显示。桌面使用同一构建步骤把启动字标和加载提示改为「LUOKUI-AI」与「正在加载插件…」。该投影只改宿主安装目录中共享入口的两条文案，沿用原脚本与加载顺序。普通 Profile 和 Safe Mode 共用此资源。版本或文案接缝不匹配时构建报告失败。上游提供启动字标和语言配置后移除投影。回归见 `test/frontend-reference-icons.test.mjs`。

`test/frontend-reference-icons.test.mjs` 执行完整前端入口及 vendor 依赖，捕获传给 Harness loader 的真实 staticModules，并用其中的 React 与 ReferenceIconRegular 渲染五类图标，覆盖实际运行包与库文件不同步的回归。

### Windows enterprise content navigation (2026-10-28)

Windows window dragging belongs to the existing 40px caption row. The Desktop
mode header and the isolated enterprise Chat header use content-area dragging
only on macOS. `chatLayoutCss(platform)` selects the embedded document's chrome
from the host platform, and the host plugin uses its existing macOS marker.
This keeps the Windows knowledge-space navigation in the client area when the
enterprise view occupies the former Chat / Work header bounds. The host platform owns this boundary for both native views.

The change lives in the owning Desktop stylesheet and enterprise view loader.
The knowledge-space buttons keep their existing navigation and menu handlers.
Run `node scripts/verify-workspace-navigation.mjs` for a temporary-profile
Electron fixture covering host/child regions, Chat → files, directory-menu
selection and back-button SVG clicks, sidebar widths, zoom, locale and theme.
The script reports its native OS explicitly; Windows installation and real-account
acceptance require a Windows run. `verify-chat-window-drag.mjs` retains the
macOS header regression.

### Enterprise usage recovery (2026-10-28)

The account usage slot consumes separately validated summary and storage sections
through the existing host IPC. Each section owns its success/error state, so its
sibling can display available data. Host reads remain fixed to the authenticated
self-service endpoints and the identity-owned cookie session. A 401 renews that
session once per usage operation; both reads share the renewal, and identity
checks bracket renewal, requests and final publication. Logs identify the failed
section and HTTP status while response bodies remain host-owned.

The Usage subscription tracks identity and connection readiness. Mounting and
explicit retry request a host read, which establishes the session when needed;
a ready transition refreshes the data. In-flight reads coalesce readiness events,
and account changes invalidate earlier responses. Repeated error notifications
wait for an explicit retry or a ready transition.

The native fixture `node scripts/verify-usage-recovery.mjs` uses an isolated
Electron profile and the actual settings plugin to verify pointer retry, ready
transitions and independently failing sections. Real-account acceptance remains
an environment-specific check.

### 安全模式语言同步（2026-10-29）

安全模式侧栏复用 preload 已消费的 Harness 活动语言。状态 IPC 只决定安全模式是否启用；侧栏在异步状态返回后读取当前语言，并在每次语言变化时原位刷新文字、辅助说明与折叠按钮名称。按钮节点和操作状态由现有挂载生命周期保留。

主进程语言回调刷新当前安全模式页的完整 view model；每轮页面操作拥有自己的刷新回调和加载序号，操作结束时释放。市场检查结果与语言变化复用同一更新通道，保留已取得的检查数据。页面原位刷新文案、问题分组和插件行，保留勾选、焦点、详细信息展开状态和操作处理中状态。启动恢复提示与恢复记录读取错误携带双语说明及原始诊断；显示时选用活动语言，原始诊断放入可展开的详细信息。智能修复请求在点击时读取语言。

此变更属于自有主进程、preload 和恢复页源码，复用 Harness `__DSH_LOCALE__` 与既有安全模式 frame 通道。独立恢复页仍使用主进程系统语言回退。验证入口为 `test/safe-mode-locale.test.mjs` 与 `node scripts/verify-safe-mode-locale.mjs`；后者使用临时 Profile、真实构建 preload、隔离 IPC 及恢复 HTML，Windows 安装版验收单独登记。
### Work completion notifications (Harness 0.2.1-rc.2, 2026-10-29)

The desktop client UI host registers `desktopWorkCompletion` through the public `sessionProjections` registry. The fold counts successful `turn/end` events after a model step in an ordinary session's own log. Fork-inherited events and subagent sessions retain a zero count. The wire view contains only a monotone completion count, latest turn, event sequence and timestamp; prompt and response text remain in the session. This adds a projection unit to the existing authenticated control stream and preserves its reconnect and cached-baseline semantics. The plugin declares the already shipped Zod dependency and the Harness projection peer.

The desktop client subscribes to the public session store and consumes `projectionsBySession` independently of catalog phase, row membership, conversation selection and animation frames. Control projections can arrive while catalog metadata is loading, fails to load, or has yet to include the session. An initial projection establishes the historical baseline; a completion timestamp at or after subscription also admits a fast task that finishes before its first control delivery. Later count advances include work completed during a transport interruption. A coalesced advance produces one notification summarizing the number of completed turns. Client lifetime state and the main process's per-session sequence watermark consume repeated snapshots once. Desktop HMR installs one owned subscription and click listener, and releases both on disposal.

The preload exposes `dshDesktopNotifications.completed` and `onClicked` using contextBridge. Main validates the sending WebContents, main frame and scalar payload, then uses native visibility, focus and minimized state to decide delivery. A focused visible window consumes the completion silently; a background, hidden or minimized window requests the Electron notification with the packaged app icon. Clicking shows/restores/focuses the window and opens the corresponding Work session through `uiWorkspace.openSession`. Before readiness and notification registration, Windows sets the Application User Model ID to `com.luokuiai.eai` for production or `com.luokuiai.eai.dev` for development. The browser Notification API retains its native implementation and permission state.

Notification audit records go to the existing `harness.log` with `[desktop-notification]`: rejected, foreground, unsupported, requested, shown, failed and clicked. `shown` records Electron's callback; Windows visual acceptance remains a separate gate. Failures retain bounded system error detail with URL and credential-value redaction. Audit facts contain session identifiers and completion metadata only.

Regression coverage: `test/work-completion-notifications.test.mjs` exercises the installed projection registry and a real AgentLoop with a fixture model transport; `test/desktop-notification.test.ts` covers the native policy and toast lifecycle at the Electron API boundary. `node scripts/verify-work-notifications.mjs` launches an isolated real Electron window with context isolation and sandbox enabled, exercises the actual preload/main IPC, icon decoding, file audit and click/session routing, and replaces only the OS toast object. Windows installed-package NOTICE-001/002/003 testing covers native sender identity, icon, visible toast, focus and restoration.

### Host confirmation dialogs and native Chat (2026-10-31)

The desktop content owner observes visible modal semantics in host body portals.
Harness Modal owns dialog content, locale, focus and dismissal; DesktopModes owns
native Chat presentation. A visible modal makes the existing present channel hide
the WebContentsView. The final dismissal recomputes presentation from the current
mode and surface state, preserving conversation and Work state.

The observer reads existing portals on mount, tracks their visibility and modal
attributes, and releases all subscriptions on unmount. It observes portal subtrees
and body child changes; streaming conversation mutations inside the app root remain
outside this subscription. Root inert and the About shadow-DOM signal keep their
existing ownership. Source changes stay in the host plugin and use the established
IPC. Run `node scripts/verify-host-dialog.mjs` for the real Harness components,
styles and Electron WebContentsView fixture; session deletion uses a fixture service.
Windows installed-package and real-account acceptance remain separate checks.
### Work 添加菜单的可见边界（Harness 0.2.1-rc.2，2026-10-30）

菜单本身拥有定位与可见高度，读取当前定位锚点、滚动及裁切祖先的交集，按行高调整设计高度。空间充足时沿用输入框上方位置；紧凑窗口中在内容区内展开完整菜单行。ResizeObserver 与窗口/滚动事件同步更新布局，关闭时清理。此逻辑直接替换 input-trigger 组件的固定顶部假设，通过现有版本兼容文件分发。

行为覆盖在 `test/input-trigger-bounds.test.mjs` 和 `test/input-trigger-scroll.test.mjs`；真实 Electron 入口为 `node scripts/verify-composer-menu-bounds.mjs`。上游菜单提供同等动态裁切布局后移除此兼容段并保留回归，验收证据见 [本轮记录](status/composer-menu-bounds-20261030.md)。

AI 对话中的添加和 `/` 指令共用原生候选列表。桌面样式为该列表应用与多代理协作添加菜单一致的宽度、圆角、行样式和 150ms 动效。`dsh-client-ui-input-trigger` 补丁提供按触发类型的样式标记。关闭时仅为退场保留上一帧列表，停用其交互，动画结束即卸载。没有退场动画时立即卸载，重新打开会取消待执行的卸载。定位使用输入框锚点的尺寸，避免缩放动画影响可见边界。输入框重新获得焦点时，若草稿仍是同一版本，保留手动打开的菜单状态，使触发器能正确显示为已展开并再次点击关闭。上游提供同等标记、退场生命周期和触发器状态同步时移除对应补丁段。

`dsh-client-ui-commands` 在候选生成阶段按桌面的 AI 对话场景移除权限与模型两项，输入框下方提供对应选择器。技能等指令的二级选择器由上游控制器管理，兼容补丁在弹层和描述上提供稳定标记，复用 Board UI 添加菜单的尺寸、表面、候选行和进场动画。改动发生在现有客户端模块执行与渲染阶段，普通 Profile 与 Safe Mode 沿用各自的模块解析基准。测试见 `test/work-command-menu.test.mjs`。上游提供按场景配置候选和选择器外观的接口后移除此补丁。

桌面 Work 的添加菜单和二级选择器使用原生悬停提示展示选项名称和完整说明。提示仅由候选行提供，测试见 `test/input-trigger-scroll.test.mjs` 和 `test/work-command-menu.test.mjs`。上游提供等效提示后移除对应兼容段。

`dsh-client-ui-attachment@0.2.1-rc.2` 的 `conversation.input.attachments` 插槽没有暴露图片尺寸和附件栏间距。版本补丁只为待发送附件栏和图片项增加样式标记。Work 样式将图片缩略图设为 48px，使用输入卡片已有的 6px 间距，混排时图片与文件底边对齐。附件注册、客户端模块解析及预览操作沿用原有流程。`scripts/verify-composer-menu-bounds.mjs` 使用已安装的附件组件测量布局和验证操作。上游提供等效样式接缝后移除标记补丁。

### 会话搜索空态归属（Harness 0.2.1-rc.2，2026-11-02）

`sidebar.workspaces.collection` 的搜索贡献项拥有合并后列表的空态。搜索组件通过可选 owner 字段 `searchPending` 传递本地历史搜索进度；桌面贡献项按本地与云端结果总数、搜索进度和云端首屏加载状态决定空态。上游原有“无匹配会话”随默认结果行一起放入 slot fallback，保留无贡献项时的独立搜索体验。搜索加载提示、结果数量上限提示与远程搜索生命周期继续由搜索组件管理。

本次直接修正已有搜索组件与共享列表的渲染条件，发行安装使用现有 `dsh-client-ui-workspace@0.2.1-rc.2` 重放文件保存修改；宿主改动位于 `packages/dsh-desktop-client-ui/client.js`。当前 single/root slot 的挂载次数、筛选范围、归档和行操作保持原契约。上游提供等价的完整搜索列表组合协议后迁移并移除该兼容段。行为回归见 `test/session-search-recovery.test.mjs`，macOS 原生组件验证见 `scripts/verify-session-search-empty.mjs`；目录与搜索接口使用隔离数据。

### 工作台对话历史（Harness 0.2.1-rc.2）

AI 对话通过 `sidebar.content` 复用新会话操作与 `sidebar.workspaces`，账号菜单位于左侧功能导航底部。`renderNewSession` 可接收渲染函数，让 Board UI 按钮使用 Harness 的原始文案、快捷键与会话导航，缺少自定义渲染时回退为原按钮。工作区及本地会话由原列表提供。企业对话通过 `sidebar.workspaces.collection` 在账号连接时追加，搜索时与本地结果合并。`sidebar.workspaces.search` 是仅在 AI 对话展开侧栏消费的根作用域单占用插槽。Board UI 渲染独占一行的快速搜索，Harness 仍管理查询、快捷键、结果与搜索焦点。工作区标题行保留视图选项和添加工作区入口。工作区与会话行菜单保留原有操作和定位，通过表面标记使用 Board UI 的配色、圆角和动效。上游提供侧栏操作和搜索渲染及菜单表面配置后可移除对应的兼容接缝。

Work 右栏由原生 `rightbar` 插槽及会话布局服务管理。普通展开占用独立列，折叠、拖宽和全屏沿用原生状态。`dsh-client-ui-conversation@0.2.1-rc.2` 提供单占用会话插槽 `conversation.session.header.toolbar`，将会话标题、模式和操作移入 Work 顶部工具栏，「对话／轨迹」保留在内容区。没有桌面挂载点时使用原生行。上游提供等价标题行位置配置后可移除该补丁段。顶部模式切换与经典界面共用新会话判定，Work 在本地提交后隐藏，企业 Chat 根据导航和 landing 状态隐藏。

Work 的「轨迹」视图以 `DefaultConversationViews` 实际渲染的视图 ID 为准。会话补丁将该 ID 标在视图容器，Work 样式据此隐藏同一滚动区的输入栏，切回「对话」时恢复可见性。编辑器保持挂载，保留草稿和附件。上游提供等价的视图标记或输入栏可见性配置后移除该兼容段。回归见 `test/workspace-conversation.test.mjs`。

`desktop.mode.content` 在 `/chat` 的对话卡片顶部居中显示聊天／工作切换器，默认显示工作。居中宽度跟随当前卡片，企业聊天原生视图从切换器下方开始绘制。切换聊天沿用企业账号提示和原生内容区，回到工作时保留会话。快捷问题继续使用 `conversation.hero.brand.title`。该标题上方展示轨道和角色动画，使用透明背景，并遵循系统的减少动态效果设置。空白工作会话的欢迎区与输入区居中成组排列，工作区及模式控件在输入框上方，PPT、Word 和 Excel 模板沿用输入区下方的原有挂载点。已开始的会话继续使用原有的底部输入区。此调整只改变现有客户端 UI 挂载，沿用当前 Profile、模块解析与企业登录桥。

`dsh-client-ui-sidebar` 和 `dsh-client-ui-workspace` 的补丁分发侧栏内容与搜索触发器接缝。上游提供等价的侧栏呈现与搜索定制后移除对应补丁段。回归见 `test/desktop-modes-ui.test.mjs` 和 `test/workspace-chrome.test.mjs`。

Harness `dsh-client-ui-workspace@0.2.1-rc.2` 的搜索请求计数跨侧栏挂载保留。浏览器在挂载时记录当前计数，仅响应挂载后的新请求，避免切换页面重放旧请求并抢焦点。上游修复请求重放后移除该补丁段。AI 对话的 Board UI 搜索框展开时过渡到整行宽度，覆盖右侧操作并暂停其交互。焦点移出时保留用户选中的下一控件。回归见 `test/session-search-recovery.test.mjs`、`test/desktop-workspace-pages.test.mjs` 和 `scripts/verify-session-search.mjs`。

原生 Work 通过 `uiWorkspace` 的导航接缝处理侧栏按钮和新会话快捷键。当前会话仍空白且未开始提交时，保留原会话和编辑器。切到历史会话后再点「新会话」，`dsh-client-ui-workspace@0.2.1-rc.2` 的 Work 导航选项会尝试恢复同一工作区里空白且可用的普通会话，保留会话 ID、已保存的草稿、附件和 Agent 预设。同一工作区的连续请求共享一次获取。Harness 最终校验该会话仍可复用，没有可用空白会话时才创建。归档或不可见会话、工作台专用会话、子代理和已开始提交的会话不参与复用。已有记录保留原样，显式工作区目标和带初始化内容的调用沿用原生导航。上游支持按导航来源复用这类空白会话后可移除此补丁段。回归见 `test/desktop-modes-ui.test.mjs` 和 `test/workbench-navigation.test.mjs`。

原生侧栏的已读状态属于 workspace 查看偏好，已有 collection slot 只在侧栏渲染其子树时传递该状态。现有 `dsh-client-ui-workspace` 补丁在 `uiWorkspace.readStatus` 提供同一份快照、订阅及单会话更新，使右侧历史与原生列表共用持久化。上游公开等价服务后移除这段兼容代码。会话录入、恢复、导出和宽窄视口回归见 `test/workspace-conversation.test.mjs`。

### 桌面工作台外壳与页面

`dsh-desktop-client-ui` 在 `shell.overlay` 提供 48px 工具栏、文字侧栏与 60px 快捷栏，在 `desktop.mode.content` 渲染 AI 对话与工作空间。工作台激活时让出 Harness 原有侧栏轨道，返回桌面会话和插件时恢复该轨道。左上角按钮与快捷键共同控制功能入口的宽度，工作区的右栏由当前功能控制。工作台颜色随 Harness 活动主题变化，文字使用随包提供的 Inter 和系统中文字体。

`desktop.mode.content` 将上游 `CenterColumn`、`RightbarColumn` 和原生定位的拖拽手柄作为 `fallback` 提供给宿主。工作台路由打开时使用新版内容区，返回经典界面时渲染同一份原生内容，避免经典右侧继续受工作台容器与右栏定位影响。此接缝只覆盖右侧内容区，左侧沿用现有侧栏贡献项。

桌面从 `/chat` 的「工作」新会话启动，旧路径 `/` 也会进入 AI 对话。客户端挂载后，通过 HTML 中已加载的工作台样式显示加载层，等同源 `/desktop-workspace/workspace-chrome.js` 可用后再呈现新版外壳。导入失败保留原始错误并提供进入原生桌面内容的入口。资源仍由当前宿主提供，普通 Profile 和 Safe Mode 的模块解析、HTML 引导及 bootstrap 顺序保持原样。行为回归见 `test/desktop-modes-ui.test.mjs`。

`workspace/pages.tsx` 及同目录组件是页面的源码。`npm run workspace:prepare` 用 esbuild 拆分页面，编译 Tailwind 4、CSS Modules 和界面素材，写到受控的 `dsh-web-frontend/dist/desktop-workspace`。页面的 React、ReactDOM、JSX runtime 都从已激活的 Harness 客户端加载器取得。HTML 仅增加样式链接，原有 bootstrap 顺序与授权入口继续生效。拖拽、图表、图标、动效和无障碍控件依赖用于编译原型对应的交互组件，安装包仅分发构建后的浏览器代码与素材。字体与组件来源见 `packages/dsh-desktop-client-ui/workspace/NOTICE.md`。

工作台路由保存在当前窗口。导航顶部显示品牌，收窄后将鼠标悬停或键盘焦点移到功能图标即可查看本地化名称。底部账号菜单提供设置入口。顶栏保留导航开关以及当前功能贡献的操作和扩展栏开关。会话、模型目录、企业账号、设置和插件安装状态仍由对应服务持有。通过原生入口打开已注册的看板、图像和代码工作区时消费 `main` 的实际 key，多代理使用 `bot-return` 公布的 surface 与 actions。该入口可用时紧随「AI 对话」，展示欢迎区的橙色动态角色。客户端收到插件注册、卸载或切换时重新同步侧栏与正文。离开页面释放 portal、监听器和订阅。模型和企业服务不可用时保留配置与重试入口。

`dsh-client-ui-sidebar@0.2.1-rc.2` 的 `sidebar.content` 接缝转交原生侧栏的面板目录、图标渲染和打开动作。桌面在客户端 UI 挂载阶段将仍具有 `main` 入口的菜单贡献项同步到新版侧栏。活动面板卸载时返回 AI 对话。该接缝只读取活动客户端注册，沿用原有 Profile、包解析和启动流程。上游开放对应目录后可移除此补丁。行为回归见 `test/desktop-modes-ui.test.mjs`、`test/desktop-workspace-pages.test.mjs` 和 `test/workspace-chrome.test.mjs`。

收起侧栏时，功能名称在图标右侧浮出。Harness Tooltip 在宿主页面绘制提示。遇到绘制在宿主之上的企业 WebContentsView 时，宿主按同一坐标在鼠标可穿透的子窗口中显示名称，正文保留原位置和宽度。`dsh-client-ui-primitives@0.2.1-rc.2` 的类型补丁允许无快捷键的提示传入带标记的标签元素，运行时沿用原 Tooltip。上游开放标签元素类型或气泡标记后可移除这项类型补丁。回归见 `test/workspace-chrome.test.mjs` 和 `test/desktop-modes-ui.test.mjs`。

AI 对话通过 `sidebar.content.renderSettings` 保留设置组件的挂载，全局侧栏底部承载账号入口。账号菜单打开设置时，弹框由同一设置组件挂载到 `body`。行为回归覆盖展开和收起侧栏时打开「常规」并返回原对话。

桌面生成的 HTML 以 `<meta name="dsh-initial-session" content="new">` 声明启动时打开空白编辑器。`dsh-client-ui-workspace@0.2.1-rc.2` 在会话和工作区列表就绪后，沿用上次所选会话的工作区或最近的工作区，优先恢复上次选中的可用草稿，其次通过「新会话」共用的复用逻辑查找同工作区的可用空白会话。找不到时由 Harness 创建。首次使用时由 Harness 初始化默认工作区。工作台会话归属从本地状态读取，无需等待市场加载完成。没有该 HTML 标记的宿主沿用原有恢复策略。上游支持配置启动会话及其复用规则后可移除该版本补丁中的启动策略。回归见 `test/workspace-initial-session.test.mjs` 和 `test/workbench-navigation.test.mjs`。

首次创建的默认工作区位于系统文稿目录下的 `luokuiai-eai/default-workspace`。`dsh-api-workspace-controller@0.2.1-rc.2` 补丁修改宿主端的路径生成，沿用原生目录解析和工作区登记逻辑。已登记的工作区保留原路径。上游支持配置产品目录名后移除此补丁。回归见 `test/default-workspace-runtime.test.ts`。

工作台外壳使用 Harness 活动主题的 CSS 变量。功能导航和列表共用 `--dsw-alias-bg-module-platform`，正文和上方的标题栏共用 `--dsw-alias-bg-layer-1`。订阅等企业模块在独立的 WebContentsView 中渲染，宿主将同一底色传给模块，深色模式下正文的 `main` 从外层继承它。多代理协作可以定制消息的 `--dsw-alias-bg-base`。主次文字使用 `--dsw-alias-label-primary`、`--dsw-alias-label-secondary`，选中态使用 `--dsw-alias-state-business-primary`。桌面文字栈通过 `--dsh-font-family-text-default` 提供本地 Inter、苹方和微软雅黑。

| 工作区 | 宿主集成 |
| --- | --- |
| 代码工作台 | `main` 面板 `code-workbench-layout` |
| 图像生成 | `main` 面板 `copylee-image-gen.paintings` |
| 任务看板 | `main` 面板 `super-kanban` |
| Bot | `sidebar.footer.action` 的 `bot-return` 提供 surface 与切换方法，正文复用 Work 会话 |

桌面工作台按左、中、右布局。左侧的 `shell.overlay` 持续挂载功能导航和账号入口。每次打开工作台，功能入口以 60px 图标栏显示，展开后宽 150px。两种宽度下，右侧紧邻同底色的停靠列表时都显示宽 0.5px、不透明度 60% 的竖线，两端分别对齐品牌区域的上沿和账号设置按钮的下沿。1× 显示器用 1 个物理像素和 30% 不透明度呈现相同的视觉重量。直接相邻的正文或浮动抽屉通过自身底色区分。左上角按钮和快捷键只切换全局功能入口的宽度，由 `data-dsh-workspace-nav-density`（`expanded` 或 `compact`）标记，切换页面时保留该选择。中间由当前功能管理正文和内部导航。已发布的任务看板与多代理协作分别依赖旧标记 `data-dsh-workspace-density=expanded` 启用项目导航和对齐聊天列表，宿主在这两个页面保留该标记。代码工作台使用插件自己的仓库栏开关，并随内容区可用宽度切换列表或抽屉视图。AI 对话与上述四个插件的内部列表和全局入口共用侧栏底色，正文背景延续至窗口标题栏。停靠列表通过 CSS 锚点标出标题栏内两种底色的交界。AI 对话的「新会话」、搜索和会话列表属于中间功能区，「聊天／工作」位于对话正文顶部，按正文宽度居中。

右侧展示当前功能实际打开的扩展。原生 Work 的文件、预览等扩展复用 Harness rightbar 及拖拽手柄。当前会话打开停靠面板时，外壳为它分配列宽，对话正文随之调整。正文与扩展区的可用总宽小于 640px 时，扩展面板从正文右侧覆盖显示，左侧的导航和会话列表仍可操作。面板全屏范围限于对话正文和扩展区。插件和模板在自己的页面中管理检查器、图库等面板，可通过 `[data-workspace-right-sidebar-slot]` 将开关放到顶栏。企业页面和嵌入应用在自己的 WebContentsView 中管理扩展，宿主按可用内容区的实际边界呈现它们。切换功能或关闭扩展后，正文使用释放出的空间。

展开和收起的功能侧栏都在底部提供 `[data-workspace-account-slot]`，位置变化时派发 `luokui:workspace-account-slot-ready`。原生设置组件通过独立的 `settings.workspace.account` 将设置动作提供给工作台账号菜单，菜单通过 React portal 挂载到侧栏底部。经典侧栏通过 `settings.launcher` 显示同一账号菜单。多代理协作可以接管经典入口以调用原生模型设置和引导，两种侧栏布局下工作台都只挂载一个账号按钮。上游提供独立的工作台账号入口后可移除这一接缝。

账号菜单打开时刷新余额等账号状态。头像只在显示身份变化时读取详细资料，并让菜单与触发器共享图片失败回退。回归见 `test/desktop-settings-view.test.mjs`。

工作台账号菜单和对话模板的「添加」菜单共用弹层样式和 150ms 动效。Harness `dsh-web-frontend@0.2.1-rc.2` 自带的共享 `Menu` 在关闭时立即卸载。构建时为实际运行的共享组件接入可选的 `animatePresence`，关闭时立即停止交互，等 CSS 退场动画结束后移除弹层。上游提供退场生命周期后可移除此接缝。

右侧有上下文面板的工作区将唯一开关挂到 `[data-workspace-right-sidebar-slot]`。插件给按钮添加 `data-workspace-right-sidebar-toggle` 后，宿主将其 SVG 显示为与原生 Work 右栏一致的 15px 轮廓图标，展开状态、提示和点击行为由插件管理。宿主在挂载和卸载时于 `document` 派发 `luokui:workspace-right-sidebar-slot-ready`，插件重新查找当前插槽并在离开时清理。宿主组件样式限制在工作台页面、工作台 portal 和该插槽中，CSS Modules 具有 `dsh_workspace_` 前缀；外部插件的弹窗与菜单可继续使用自己的样式。
