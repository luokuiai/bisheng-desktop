# Design

## Context

- `HostedAppView` 用独立分区、`sandbox`、`contextIsolation` 的 `WebContentsView` 运行 `/apps/{slug}`；`ownsRequest` 只放行所属代理路径并提供企业凭据。
- 宿主已有外观来源 `appearance()`（`{ theme: 'light' | 'dark', palette? }`），当前只被 `kind === 'knowledge-file'` 使用。
- 模块页通过 `moduleThemeScript` 注入路由范围、`MODULE_THEME_CSS` 调色板与 iframe 反色逻辑，不适合直接用于第三方托管应用。
- 应用视图在关闭、切换账号、窗口重载时销毁；`did-finish-load` 在整页加载完成后触发，站内路由不触发。

## Decisions

### 1. 只有主题值，不需要会话标识

桌面端只负责“当前桌面是什么主题”。应用如何区分浏览器偏好与本次桌面会话、何时重新对齐，由应用侧实现决定；桌面端不生成、不传递会话标识，避免把应用侧的会话语义写进宿主契约。

### 2. 复用 `applyTheme`，按类型分流

`HostedAppView.applyTheme` 改为：

- `kind === 'knowledge-file'`：保持现有的 `insertCSS(MODULE_THEME_CSS)` 与 `moduleThemeScript(theme, palette)`。
- `kind === 'app'`：只执行新的轻量投递脚本，不 `insertCSS`，不传 `palette`。

去重摘要对应用类型只使用主题值；对文件预览保持现有“主题 + 调色板表面色”摘要。

### 3. 轻量投递脚本

在 `src/main/enterprise/chat-module-theme.ts` 新增导出，形状如下（示意）：

```ts
export function hostedAppThemeScript(theme: 'light' | 'dark'): string {
  return `(() => {
    document.documentElement.dataset.dshHostTheme = '${theme}';
    window.dispatchEvent(new CustomEvent('dsh:appearance', { detail: { theme: '${theme}' } }));
  })()`
}
```

- 不设置 `html.dark`，由应用自己决定是否切换。
- 不传递 `palette`、凭据、`location` 或其他宿主对象。
- 与 `moduleThemeScript` 分开导出，避免后续误用于模块页。

### 4. 投递时机

- `open()` 创建视图时不投递，避免在文档尚未就绪时执行。
- `did-finish-load` 时必定投递一次，并在投递后清除摘要，确保整页加载后的新文档一定收到主题。
- `present()` 可见时投递；摘要相同则跳过。
- 桌面主题变化会改变 `appearance()` 结果，下一次 `present()` 自动投递新值，无需新增订阅。

### 5. 失败处理

- `executeJavaScript` 失败只记录 `[enterprise-app] theme_delivery_failed`，不进入错误态。
- 应用未响应时脚本执行成功但无副作用，桌面端不做检测或提示。

## Risks / Trade-offs

- 投递发生在 `did-finish-load` 之后，应用可能先按自身规则渲染一帧再切换；是否消除首屏闪烁由应用侧决定。
- 不传会话标识意味着桌面端无法控制“重新进入时重新对齐”，该行为依赖应用侧对视图重建/整页加载的判断；桌面端契约只保证“每次都下发当前主题”。

## Migration Plan

1. 先加脚本导出与测试，不改变现有文件预览行为。
2. 再接 `kind === 'app'` 分支，应用未响应时无可见变化。
3. 回滚只需移除应用分支，文件预览与模块页不受影响。

## Open Questions

无。
