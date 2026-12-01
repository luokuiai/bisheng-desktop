# 知识空间文件在客户端内嵌预览

## 现象与根因

企业工作台知识空间的文件预览由网页以 `window.open(url, '_blank')` 打开，地址为
`<origin>/workspace/knowledge/file/<fileId>?name=&type=&spaceId=`（见毕昇前端
`pages/knowledge/SpaceDetail/index.tsx`、`KnowledgeSpacePreviewDrawer.tsx`）。

`src/main/enterprise/chat-view.ts` 的弹出处理器只把 `/workspace/apps|square` 页面发起的
`/apps/<slug>` 识别为内嵌应用；其余 http(s) 一律 `shell.openExternal`，因此文件预览落到系统浏览器，
登录态、主题和返回路径都与客户端其他模块页割裂。

## 实现

- `hostedApplication()` 返回 `kind: 'app' | 'knowledge-file'`。文件目标只接受同源
  `/workspace/knowledge/file/<fileId>`，只重放 `name`、`type`、`spaceId` 三个查询参数（单值上限 512），
  拒绝其他参数与 hash。应用目标保持原有 `/apps/<slug>` 规则。
- 文件来源放宽到任意 `/workspace` 页面：知识空间列表与聊天引用中的文件都能内嵌；应用入口仍只接受
  应用中心和广场页面。
- `HostedAppView` 复用同一套隔离分区、原生子视图和宿主座位（`hostedAppBounds`），按类型区分请求策略：
  - 文件预览页的同源文档与 API 请求继续注入身份 cookie，过期时同样给出可重试错误；
  - 预签名文档、媒体等跨源 `GET/HEAD` 资源原样放行且不附加企业 cookie，跨源其他方法和非 http(s)
    请求仍取消；主 frame 导航仍限定企业 origin，子 frame 允许存储域。
- 文件预览路由匹配模块主题范围，加载完成后注入 `moduleThemeScript` 与 `MODULE_THEME_CSS`，深色宿主下
  不再闪白页面。
- 客户端共享 UI 新增 `hostedFileBack`、`hostedFileLoading`、`hostedFileError` 文案；`kind` 存在时
  显示“返回知识空间 / 正在打开文件… / 文件加载失败。”，应用目标沿用原文案。

## 验证

- `test/enterprise-chat-view.test.ts`：新增 3 个用例（共 80 项通过），覆盖知识空间与聊天页面触发内嵌、
  身份 cookie 注入、跨源签名资源放行、跨源 POST/file 协议与错误内容进程拒绝、非法参数与 hash 回落浏览器。
- `test/desktop-modes-ui.test.mjs`：新增 1 个用例（75 项通过），覆盖文件目标的中英文返回、加载和失败文案，
  并确认返回按钮调用 `closeHostedApp`。
- `npm run typecheck`、`npm run build` 通过；构建产物 `out/main/index.js` 已包含文件预览分支。
- `git diff --check` 通过（仅 `packages/ppt-runtime/core/lib/bin.js` 的既有换行警告，无内容差异）。
- 完整 `npm test` 在本机未全绿：31 个文件失败，均为环境问题（`node-safe-delete` 批量删除守卫、
  Windows 符号链接 EPERM、pnpm tarball 解包、本机语言影响英文断言等），拒绝清单集中在 Office/插件/
  安装证据与内容安全用例，与本次改动的企业聊天视图和桌面模式 UI 无关；相关两个文件单独运行为 155 项通过。
  该结果不能作为完整回归通过的证据。

## 未验证

- 未在真实企业账号与 3006 环境确认 PDF/Office/网页链接三类文件的转换产物加载、AI dock 及下载按钮行为。
- 未执行 Windows 安装包实机验收；跨源资源放行依赖真实存储域名，需要在目标环境观察一次预览页网络面板。
- 未验证文件预览页内 `FileAiDock` 的剪贴板、附件选择等权限需求；隔离分区当前拒绝全部权限，若实际交互需要再按最小范围放行。
