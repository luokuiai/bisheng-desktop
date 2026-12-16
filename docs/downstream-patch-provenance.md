# 下游补丁来源清单

`upstream/V0.14.1`（与 BiSheng `v1.4.2` 逐字节一致）为公共补丁基线。当前仓库采用**双层补丁隔离**：

1. **`patches/`（上游只读基线层，47 个 `.patch`）**：必须与 `upstream/V0.14.1` 逐字节一致，严禁直接修改。
2. **`patches-dtt/`（TanTan-AI / DTT 定制增量层，14 个 `.patch`）**：在干净应用 `patches/` 之后通过 `scripts/apply-patches.mjs` 叠加执行；每条补丁必须固定登记 SHA-256 并在 [manifest.json](file:///Users/cosouly/orca/workspaces/bisheng-desktop/verify-worktree-v142-dtt/patches-dtt/manifest.json) 说明意图、移除条件和验证测试。

## 1. 上游基线补丁（`patches/`，共 47 个）

| 补丁 | 来源 | 当前状态 |
| --- | --- | --- |
| `@deepseek-ai+cordis-plugin-loader+1.2.0-alpha.2.patch` | `upstream/V0.14.1` | 字节一致 |
| `@deepseek-ai+dsh+0.2.3-alpha.3.patch` | `upstream/V0.14.1` | 字节一致 |
| `@deepseek-ai+dsh-agent-loop+0.2.3-alpha.3.patch` | `upstream/V0.14.1` | 字节一致 |
| `@deepseek-ai+dsh-api-remotes+0.2.3-alpha.3.patch` | `upstream/V0.14.1` | 字节一致 |
| `@deepseek-ai+dsh-api-session-controller+0.2.3-alpha.3.patch` | `upstream/V0.14.1` | 字节一致 |
| `@deepseek-ai+dsh-app-boot+0.2.3-alpha.3.patch` | `upstream/V0.14.1` | 字节一致 |
| `@deepseek-ai+dsh-client-file-upload+0.2.3-alpha.3.patch` | `upstream/V0.14.1` | 字节一致 |
| `@deepseek-ai+dsh-client-modules+0.2.3-alpha.3.patch` | `upstream/V0.14.1` | 字节一致 |
| `@deepseek-ai+dsh-client-shortcuts+0.2.3-alpha.3.patch` | `upstream/V0.14.1` | 字节一致 |
| `@deepseek-ai+dsh-client-ui-agent-preset+0.2.3-alpha.3.patch` | `upstream/V0.14.1` | 字节一致 |
| `@deepseek-ai+dsh-client-ui-attachment+0.2.3-alpha.3.patch` | `upstream/V0.14.1` | 字节一致 |
| `@deepseek-ai+dsh-client-ui-chat+0.2.3-alpha.3.patch` | `upstream/V0.14.1` | 字节一致 |
| `@deepseek-ai+dsh-client-ui-conversation+0.2.3-alpha.3.patch` | `upstream/V0.14.1` | 字节一致 |
| `@deepseek-ai+dsh-client-ui-deliverables+0.2.3-alpha.3.patch` | `upstream/V0.14.1` | 字节一致 |
| `@deepseek-ai+dsh-client-ui-input-trigger+0.2.3-alpha.3.patch` | `upstream/V0.14.1` | 字节一致 |
| `@deepseek-ai+dsh-client-ui-layout+0.2.3-alpha.3.patch` | `upstream/V0.14.1` | 字节一致 |
| `@deepseek-ai+dsh-client-ui-model-selection+0.2.3-alpha.3.patch` | `upstream/V0.14.1` | 字节一致 |
| `@deepseek-ai+dsh-client-ui-primitives+0.2.3-alpha.3.patch` | `upstream/V0.14.1` | 字节一致 |
| `@deepseek-ai+dsh-client-ui-settings+0.2.3-alpha.3.patch` | `upstream/V0.14.1` | 字节一致 |
| `@deepseek-ai+dsh-client-ui-settings-general+0.2.3-alpha.3.patch` | `upstream/V0.14.1` | 字节一致 |
| `@deepseek-ai+dsh-client-ui-sidebar+0.2.3-alpha.3.patch` | `upstream/V0.14.1` | 字节一致 |
| `@deepseek-ai+dsh-client-ui-sidebar-browser+0.2.3-alpha.3.patch` | `upstream/V0.14.1` | 字节一致 |
| `@deepseek-ai+dsh-client-ui-skill+0.2.3-alpha.3.patch` | `upstream/V0.14.1` | 字节一致 |
| `@deepseek-ai+dsh-client-ui-trajectory+0.2.3-alpha.3.patch` | `upstream/V0.14.1` | 字节一致 |
| `@deepseek-ai+dsh-client-ui-workspace+0.2.3-alpha.3.patch` | `upstream/V0.14.1` | 字节一致 |
| `@deepseek-ai+dsh-config-editor+0.2.3-alpha.3.patch` | `upstream/V0.14.1` | 字节一致 |
| `@deepseek-ai+dsh-http-proxy+0.2.3-alpha.3.patch` | `upstream/V0.14.1` | 字节一致 |
| `@deepseek-ai+dsh-llm-deepseek+0.2.3-alpha.3.patch` | `upstream/V0.14.1` | 字节一致 |
| `@deepseek-ai+dsh-llm-pi-ai+0.2.3-alpha.3.patch` | `upstream/V0.14.1` | 字节一致 |
| `@deepseek-ai+dsh-mcp-client+0.2.3-alpha.3.patch` | `upstream/V0.14.1` | 字节一致 |
| `@deepseek-ai+dsh-office-kit+0.2.3-alpha.3.patch` | `upstream/V0.14.1` | 字节一致 |
| `@deepseek-ai+dsh-plugin-manager+0.2.3-alpha.3.patch` | `upstream/V0.14.1` | 字节一致 |
| `@deepseek-ai+dsh-session-persistence+0.2.3-alpha.3.patch` | `upstream/V0.14.1` | 字节一致 |
| `@deepseek-ai+dsh-session-persistence-jsonl+0.2.3-alpha.3.patch` | `upstream/V0.14.1` | 字节一致 |
| `@deepseek-ai+dsh-settings+0.2.3-alpha.3.patch` | `upstream/V0.14.1` | 字节一致 |
| `@deepseek-ai+dsh-skill+0.2.3-alpha.3.patch` | `upstream/V0.14.1` | 字节一致 |
| `@deepseek-ai+dsh-subprocess-local+0.2.3-alpha.3.patch` | `upstream/V0.14.1` | 字节一致 |
| `@deepseek-ai+dsh-system-prompt+0.2.3-alpha.3.patch` | `upstream/V0.14.1` | 字节一致 |
| `@deepseek-ai+dsh-web-frontend+0.2.3-alpha.3.patch` | `upstream/V0.14.1` | 字节一致 |
| `@deepseek-ai+dsh-workspace+0.2.3-alpha.3.patch` | `upstream/V0.14.1` | 字节一致 |
| `@deepseek-ai+libreoffice-kit+0.2.3.patch` | `upstream/V0.14.1` | 字节一致 |
| `@deepseek-ai+node-addon-system+0.1.2.patch` | `upstream/V0.14.1` | 字节一致 |
| `@earendil-works+pi-ai+1.3.0.patch` | `upstream/V0.14.1` | 字节一致 |
| `node-pty+1.2.0-beta.15.patch` | `upstream/V0.14.1` | 字节一致 |
| `pnpm+10.34.5.patch` | `upstream/V0.14.1` | 字节一致 |
| `sherpa-onnx-node+1.13.8.patch` | `upstream/V0.14.1` | 字节一致 |
| `undici+8.12.4.patch` | `upstream/V0.14.1` | 字节一致 |

## 2. DTT 定制补丁层（`patches-dtt/`，共 14 个）

| 补丁 | 模式 | 已登记 SHA-256 |
| --- | --- | --- |
| `patches-dtt/@deepseek-ai+dsh-api-session-controller+0.2.3-alpha.3.patch` | `overlay` | `289fda632a9e04497e600dc0b3c0929c1ce6a66e1825278dbe85559ea1a02086` |
| `patches-dtt/@deepseek-ai+dsh-client-ui-agent-preset+0.2.3-alpha.3.patch` | `overlay` | `be132b1b52a7f0823f8875d52b5ba3094782f789518d1156dec919507cc70306` |
| `patches-dtt/@deepseek-ai+dsh-client-ui-commands+0.2.3-alpha.3.patch` | `dtt-only` | `da8d6b10aed9836ef3edc7621663e26f6b131c68d97b725c380b5fd583c32ad1` |
| `patches-dtt/@deepseek-ai+dsh-client-ui-conversation+0.2.3-alpha.3.patch` | `overlay` | `dbb7b15be6ea84cb28d224c5210d637378dc40365ac053f78acfc2947f897902` |
| `patches-dtt/@deepseek-ai+dsh-client-ui-input-trigger+0.2.3-alpha.3.patch` | `overlay` | `d5ac4d4f917d9ffa5c26f3d714f0c697dc557aa9f5dd1739fb70e7422dcfb40f` |
| `patches-dtt/@deepseek-ai+dsh-client-ui-model-selection+0.2.3-alpha.3.patch` | `overlay` | `19c3467804b2ab371521c31202e599587735a90510d838dd2a954172e4ca284a` |
| `patches-dtt/@deepseek-ai+dsh-client-ui-plugin-manager+0.2.3-alpha.3.patch` | `dtt-only` | `8a3cd72e44ebbe1a9b496c73c7662930e0f76d5f206cf95400abeaaee923950e` |
| `patches-dtt/@deepseek-ai+dsh-client-ui-primitives+0.2.3-alpha.3.patch` | `overlay` | `a083ed0e3795489db4c2abc7291d787a5c72befaf56e99f69af8c75b149d16ee` |
| `patches-dtt/@deepseek-ai+dsh-client-ui-schedule+0.2.3-alpha.3.patch` | `dtt-only` | `9e7d959b2372bae21f152aec279686486de02abbcf0713c819b8ba311a19e7ce` |
| `patches-dtt/@deepseek-ai+dsh-client-ui-settings-general+0.2.3-alpha.3.patch` | `overlay` | `a4740ae7dc904874275ec63c54b6101e3040e920c0a38aedf5dc23b6cb73857e` |
| `patches-dtt/@deepseek-ai+dsh-client-ui-workspace+0.2.3-alpha.3.patch` | `overlay` | `04de15b90245b979df549249c3588046adee95e531439d44c69afedbf443b3d1` |
| `patches-dtt/@deepseek-ai+dsh-llm+0.2.3-alpha.3.patch` | `dtt-only` | `46a8dc3e049d764daa8260a42b9f63e4a2a4397a175b4346d4b20f05a4b63b9b` |
| `patches-dtt/@deepseek-ai+dsh-web-frontend+0.2.3-alpha.3.patch` | `overlay` | `fe92e937461fb65db8abb965c78121a4f8c65e424c4b9ee6802642167aa7fcc7` |
| `patches-dtt/pnpm+10.34.5.patch` | `overlay` | `63111a03d41db79d51f7638928d904825a756196f9295aff3d89ae90b0e7759e` |

- `dsh-web-frontend` 补丁已清除构建期写入的 `dist/index.html`、`dist/manifest.webmanifest` 与 `dsh-desktop-logo*.png` 产物漂移，仅保留 `dist/assets/index-BeE8uOOg.js` 的启动文案定制。

## Windows CI 平台归属修正

`test/packaged-layout.test.mjs` 中下游新增的两个 BISHENG Linux SUID 安装脚本测试迁至 `test/enterprise-linux-installer.test.mjs`。断言保持不变，Linux CI 明确执行；Windows 不执行 POSIX shell/权限用例，其余打包布局测试继续运行。原文件的精确 blob 记录随此搬迁更新，未扩大路径白名单。Windows CI 使用 PowerShell 和系统原生 tar，公共 generation 构建审批测试保持原样。本次未修改 upstream。
