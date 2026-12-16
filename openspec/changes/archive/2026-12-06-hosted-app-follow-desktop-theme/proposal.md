# Proposal

## Why

桌面客户端内嵌运行的企业托管应用（如 `/apps/bid-briefing`、`/apps/transport-intel-briefing`）各自有自己的浅色/深色主题，与桌面端设置互不关联：桌面切成深色后，应用仍按自己保存的偏好或系统偏好显示，同一窗口内出现明暗不一致。

## What Changes

- 对所有 `/apps/{slug}` 托管应用统一下发当前已解析的明暗主题（`light` 或 `dark`），复用现有 `HostedAppView` 的宿主外观来源，不依赖应用声明或配置。
- 只在托管应用视图内投递一个轻量信号：文档上的主题属性与一个主题事件；不注入模块页 `MODULE_THEME_CSS`，不传递调色板对象，不读写应用存储。
- 应用首次呈现、整页加载完成、桌面主题变化后的下一次呈现时投递；同一主题的重复呈现不重复投递。
- 应用内自己的切换属于应用行为，桌面端不感知、不覆盖、不提示、不回写；应用下一会话如何重新对齐由应用侧变更负责。
- 知识文件预览、企业 Chat、模块页的现有主题注入保持不变。

## Capabilities

### New Capabilities

（无）

### Modified Capabilities

- `enterprise-hosted-app`：新增“托管应用接收桌面当前明暗主题”的要求，约束投递范围、投递时机与隔离边界。

## Impact

- `src/main/enterprise/hosted-app-view.ts`：主题投递范围从仅知识文件扩展到 `kind === 'app'`，保留原有文件预览行为。
- 主题投递脚本放在 `src/main/enterprise/chat-module-theme.ts` 同目录的新导出，避免与模块页脚本混淆。
- `test/enterprise-chat-view.test.ts`：补充托管应用主题投递与知识文件预览不变的回归。
- 无新增依赖、无 IPC 或预加载脚本变更、无数据迁移。
