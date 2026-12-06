# UI 依赖来源迁移进度

## 目标和当前状态

执行顺序已按用户澄清调整：首先将 Desktop 现有 UI 拦截改到 `dsh-client-ui` 源码，然后再切换依赖来源。源码逐项台账见 UI 仓库根目录 `DESKTOP-PORTS.md`；当前已开始修改源码，尚未完成全部 patch 和运行时拦截迁移。

在 `bisheng-desktop` 的 `feature/ui-package-switch` 分支实施，从 `origin/develop` 的 `6d0504d` 开始。UI 唯一维护源码来自 `luokuiai/dsh-client-ui`，Desktop 消费该仓库生成的包。

正式 UI dependencies 与 package-lock 尚未切换。插件管理页已在独立开发 Profile 从源码构建并接入完整应用，其他包仍使用现有分发包；具体入口与验证边界见文末。

公共控件、Desktop 适配层、业务组合和左侧导航的源码归属见 [公共 UI 组件清单](shared-ui-components.md)。

不要求改变包 scope：来源切换和名称迁移是两件事。如果采用自有 registry/scope，需要确认 npm alias 在 Harness manifest、peer、Profile 和模块图中的实际兼容性，不能仅凭 npm 能安装推断可用。

## 已落地

- 增加 `npm run ui:migration:check -- <source-checkout>`，检查所有直接 UI 依赖及其运行时 UI 依赖闭包。
- 从 package manifest 发现 UI 包，不限定 `packages/client`，支持 `packages/extensions/ui-cordis`。
- 检查源码目录及 `exports["."]`、`exports["./client"]` 和 main 实际文件。
- 报告未包含在 UI 仓库中的 `workspace:` 构建依赖，以及当前 UI patch 文件。
- 未构建或源码不完整时命令以退出码 1 失败；报告不能作为客户端加载成功的证据。
- 在 UI 源码仓库补齐同基线上游 `packages/extensions/ui-cordis`；该补充目前是 UI 仓库中的未提交文件。

首次检查的结果为：39 个直接依赖，40 个运行时 UI 包，23 份 UI patch，缺少 ui-cordis。补齐后扫描到 57 个源码包，运行时闭包无源码缺项；入口仍未生成。

## 消费路径及切换前提

本次涉及 Profile 组合、后端包入口、客户端发现、HTML 引导和客户端激活。包的查找基准继续使用 Profile 和当前安装目录；普通 Profile 与 Safe Mode 都必须验证。暂不修改 loader、fallback、bootstrap 顺序或用户数据。

动态 UI 包通过其后端 package manifest 提供 client 声明，再向 `window.__ModuleLoader__` 注册。静态 UI 库（如 primitives）由 Web 外壳编译时链接，已有 `dsh-web-frontend` 产物中可能保存旧实现。只改 dependencies 无法证明这些静态组件已经替换，必须一起验证并重建外壳。

自有源码中的 `tsdown.config.ts` 引用缺失的 `packages/client/tsdown.client.ts`，其共享构建配置还依赖模块清单、Web platform 定义和 scripts。tsconfig 也引用上游根配置与非 UI project references。不能直接把源码子目录写成 Git 依赖，或让 CI 依赖工作区旁边的一份个人 checkout。

## 后续实际切换顺序

1. 在 `dsh-client-ui` 建立独立可重放的构建入口，锁定工具和 Harness runtime 依赖，补足共享构建输入。生成物不提交为源码副本。
2. 将 23 份 UI patch 对应行为移入自有源码，保留行为回归；不能把针对官方 lib 的 patch 机械施加到自有产物。
3. 构建完整所需的 UI 包及使用自有静态 UI 库的 Web 外壳，验证入口、类型、locale、字体、worker、PDF/Excel 分块和 license。
4. 选择实际可用的分发方式并固定版本/integrity。可以使用自有 registry 或仓库内受控源码输入；不写入尚不存在的 `@luokuiai` 包版本。
5. 修改 Desktop 的 UI dependencies 以及传递依赖约束。核对 lock 全部 UI 节点，避免嵌套路径继续下载官方同名 UI 包。保持非 UI Harness 服务来源。
6. 使用 npm 生成锁文件，从无旧输出环境执行 npm ci，检查 postinstall。删除已迁移 UI patch；保留非 UI runtime 补丁。
7. 验证普通 Profile、Safe Mode 的包入口、模块图、bootstrap 执行、插件激活和实际 UI。保留原始 cause 和插件恢复入口。
8. 验证安装包实际资源与启动，尤其检查 primitives/slots/React 单例是否来自本次构建。

## 本批验证

### 原生组件嵌入验证

新增 `scripts/verify-local-ui-integration.mjs`，通过本地回环 HTTP 加载 Desktop 实际携带的 Harness Web 外壳与共享 React，直接编译 UI 源码，并组合实际 Desktop settings-controls。Electron 的 sandbox 与 Web 安全保持开启。测试使用临时 userData 和 DSH_HOME，结束后清理；截图与结果写入忽略目录 `artifacts/local-ui-integration-*`。

执行：

```bash
node scripts/verify-local-ui-integration.mjs <dsh-client-ui-checkout> [desktop-with-installed-dependencies]
```

在 macOS / Electron 43.0.0 中，760px、1100px 窗口宽度 × 中英文 × 深浅色的 8 组场景通过。验证源 CSS、真实字号下拉回调、页签草稿保留、文件预览动作、菜单退场 inert 与重开、候选列表滚动和弹窗边界。结果记录实际主题色、文字对比度、圆角、文档溢出及截图。

最初测试页漏载基础 theme CSS，并错误地用 `data-ds-dark-theme="false"` 表示浅色，导致截图主题错误；已改为按属性存在性切换 Harness 主题，同时同步 Desktop 控件需要的 `.dark` 类。检查增加实际颜色与几何断言，不能仅依赖交互通过。

本测试只验证迁移组件与 Desktop 已安装外壳/控件组合。宿主数据使用 fixture，未替换应用 package-lock，未证明完整 Harness Profile 启动或安装包迁移通过；Windows 尚未执行。

- `test/ui-package-migration.test.mjs`：覆盖缺失的传递 UI 包、非 client 目录发现、未构建 exports 和外部 workspace 依赖。
- 新 worktree 未安装依赖，测试临时复用原工作目录中的现有 node_modules；这不等于干净安装通过。
- 当前环境找不到 npm 可执行文件，尚未执行 npm ci、完整 typecheck、build 或全量测试。
- 已执行上述原生组件验证，并补充插件管理页的完整 macOS 开发应用验收；尚未完成全量应用依赖切换、运行时拦截迁移或生成安装包。
# 插件管理页已接入完整开发应用

本轮优先将 `dsh-client-ui/packages/client/ui-plugin-manager` 从源码构建，并在独立开发 Profile 替换原 `ui-plugin-manager`。页面的 controller、插件列表、安装检查、启停与卸载接口仍连接真实 Harness；没有 fixture store。其他 UI 包尚未切换。

在已按正常开发流程准备好 workspace、Office、PPT 资源、且依赖已安装的 checkout 中运行：

```bash
BISHENG_DEV_USER_DATA="<temporary-directory>/ui-migration-view" \
BISHENG_DEV_PORT_OFFSET=61 \
OWNED_UI_DEBUG_PORT=45350 \
node scripts/run-owned-plugin-manager.mjs <dsh-client-ui> [desktop-with-dependencies]
```

此命令每次先执行源仓库的严格类型检查和构建，再启动 Electron。输出位于 `.build/owned-ui/plugin-manager`。专用 Profile 的用户 patch 停用原管理页，插入构建包的文件入口；后端和客户端发现均以该包为基准。Host 原生依赖仍从当前 Desktop 提供，不改共享安装目录。

可在同一应用运行期间执行：

```bash
node scripts/verify-owned-plugin-manager.mjs
```

验证脚本只读取当前 loopback Electron 调试端口，在真实管理页检查来源、脚本响应字节、单次挂载、详情返回、刷新、安装弹窗和 Esc 关闭；不实际安装、卸载或切换现有插件。结果和截图写入 `artifacts/owned-plugin-manager/`。调试端口仅用于本地开发验收。

回退时关闭这个开发实例，在专用 Profile 的 `cordis.patch.yml` 移除 `ui-plugin-manager` 禁用项及 `ui-plugin-manager-owned` 插入项后正常启动。操作只适用于这个临时 Profile，保留其他用户 patch。当前仍会有 Profile 审计提示文件入口不是市场安装包；它是开发源码投影，实际加载以 boot graph、响应字节和 UI 验证为准。

当前通过管理页 strict TypeScript 检查、16 项源码行为测试以及 macOS 完整开发应用验证。Safe Mode、Windows、干净安装、完整仓库回归和正式安装包未验收。尚未修改正式 dependency/lockfile，也未删除仍供其他消费者使用的原包补丁。
