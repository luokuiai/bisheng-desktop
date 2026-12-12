# 下游补丁来源清单

`upstream/V0.14.1` 仍是官方审查基线。当前集成树同时保留两类来源。`upstream` 条目必须与该基线逐字节一致，`integration` 条目必须使用下表固定的集成 SHA-256，并在本文件登记。未登记文件、来源引用不存在、基线条目字节漂移和集成条目哈希漂移都会使 provenance 测试失败。`verify:boundary` 继续独立执行官方 V0.14.1 边界门禁。

| 补丁 | 来源 | 当前状态 |
| --- | --- | --- |
| `@deepseek-ai+cordis-plugin-loader+1.2.0-alpha.2.patch` | `upstream/V0.14.1` | 字节一致 |
| `@deepseek-ai+dsh+0.2.3-alpha.3.patch` | `upstream/V0.14.1` | 字节一致 |
| `@deepseek-ai+dsh-agent-loop+0.2.3-alpha.3.patch` | `upstream/V0.14.1` | 字节一致 |
| `@deepseek-ai+dsh-api-remotes+0.2.3-alpha.3.patch` | `upstream/V0.14.1` | 字节一致 |
| `@deepseek-ai+dsh-api-session-controller+0.2.3-alpha.3.patch` | `integration`，基于 BiSheng `71871496f42b53578e9143ac592a1a48b960fa08` | 已登记集成 SHA-256 `29376ead91ce570d9a5bdf93cff171e03bf5941d4db4fb07044f261d76f82263` |
| `@deepseek-ai+dsh-app-boot+0.2.3-alpha.3.patch` | `upstream/V0.14.1` | 字节一致 |
| `@deepseek-ai+dsh-client-file-upload+0.2.3-alpha.3.patch` | `upstream/V0.14.1` | 字节一致 |
| `@deepseek-ai+dsh-client-modules+0.2.3-alpha.3.patch` | `upstream/V0.14.1` | 字节一致 |
| `@deepseek-ai+dsh-client-shortcuts+0.2.3-alpha.3.patch` | `upstream/V0.14.1` | 字节一致 |
| `@deepseek-ai+dsh-client-ui-agent-preset+0.2.3-alpha.3.patch` | `integration`，基于 BiSheng `71871496f42b53578e9143ac592a1a48b960fa08` | 已登记集成 SHA-256 `7df20b88783aafccd1b4c51688ed03d2404bb38d1b98d2a00b52f8689eadce0f` |
| `@deepseek-ai+dsh-client-ui-attachment+0.2.3-alpha.3.patch` | `upstream/V0.14.1` | 字节一致 |
| `@deepseek-ai+dsh-client-ui-chat+0.2.3-alpha.3.patch` | `upstream/V0.14.1` | 字节一致 |
| `@deepseek-ai+dsh-client-ui-commands+0.2.3-alpha.3.patch` | `integration`，基于 BiSheng `71871496f42b53578e9143ac592a1a48b960fa08` | 已登记集成 SHA-256 `da8d6b10aed9836ef3edc7621663e26f6b131c68d97b725c380b5fd583c32ad1` |
| `@deepseek-ai+dsh-client-ui-conversation+0.2.3-alpha.3.patch` | `integration`，基于 BiSheng `71871496f42b53578e9143ac592a1a48b960fa08` | 已登记集成 SHA-256 `705dbb2a06e003a4aca5b76b1ba536bf949c40ccf7333a46a62b81e830549462` |
| `@deepseek-ai+dsh-client-ui-deliverables+0.2.3-alpha.3.patch` | `upstream/V0.14.1` | 字节一致 |
| `@deepseek-ai+dsh-client-ui-input-trigger+0.2.3-alpha.3.patch` | `integration`，基于 BiSheng `71871496f42b53578e9143ac592a1a48b960fa08` | 已登记集成 SHA-256 `bc6ba1eab4a3549596e3acd8b7e971845d4af1dd5f5ca0b612f9ca5634be96e1` |
| `@deepseek-ai+dsh-client-ui-layout+0.2.3-alpha.3.patch` | `upstream/V0.14.1` | 字节一致 |
| `@deepseek-ai+dsh-client-ui-model-selection+0.2.3-alpha.3.patch` | `integration`，基于 BiSheng `71871496f42b53578e9143ac592a1a48b960fa08` | 已登记集成 SHA-256 `737d64ed525e4ba115c014f195d11c624395a555b028594c780908a944b2002b` |
| `@deepseek-ai+dsh-client-ui-plugin-manager+0.2.3-alpha.3.patch` | `integration`，基于 BiSheng `71871496f42b53578e9143ac592a1a48b960fa08` | 已登记集成 SHA-256 `8a3cd72e44ebbe1a9b496c73c7662930e0f76d5f206cf95400abeaaee923950e` |
| `@deepseek-ai+dsh-client-ui-primitives+0.2.3-alpha.3.patch` | `integration`，基于 BiSheng `71871496f42b53578e9143ac592a1a48b960fa08` | 已登记集成 SHA-256 `600c18867fdb1a7508ebe80aab86d8af61d2bb7a112504833a23389665015325` |
| `@deepseek-ai+dsh-client-ui-schedule+0.2.3-alpha.3.patch` | `integration`，基于 BiSheng `71871496f42b53578e9143ac592a1a48b960fa08` | 已登记集成 SHA-256 `9e7d959b2372bae21f152aec279686486de02abbcf0713c819b8ba311a19e7ce` |
| `@deepseek-ai+dsh-client-ui-settings+0.2.3-alpha.3.patch` | `upstream/V0.14.1` | 字节一致 |
| `@deepseek-ai+dsh-client-ui-settings-general+0.2.3-alpha.3.patch` | `integration`，基于 BiSheng `71871496f42b53578e9143ac592a1a48b960fa08` | 已登记集成 SHA-256 `8c3139e13284c6d4eb31037f02d86f1b18f2e92e2d53b7e8a71701009c019019` |
| `@deepseek-ai+dsh-client-ui-sidebar+0.2.3-alpha.3.patch` | `upstream/V0.14.1` | 字节一致 |
| `@deepseek-ai+dsh-client-ui-sidebar-browser+0.2.3-alpha.3.patch` | `upstream/V0.14.1` | 字节一致 |
| `@deepseek-ai+dsh-client-ui-skill+0.2.3-alpha.3.patch` | `upstream/V0.14.1` | 字节一致 |
| `@deepseek-ai+dsh-client-ui-trajectory+0.2.3-alpha.3.patch` | `upstream/V0.14.1` | 字节一致 |
| `@deepseek-ai+dsh-client-ui-workspace+0.2.3-alpha.3.patch` | `integration`，基于 BiSheng `71871496f42b53578e9143ac592a1a48b960fa08` | 已登记集成 SHA-256 `289becce8e8b4591edb6f2dfb5bfaa5618c4df8f356b16ef33b53415a5e58b72` |
| `@deepseek-ai+dsh-config-editor+0.2.3-alpha.3.patch` | `upstream/V0.14.1` | 字节一致 |
| `@deepseek-ai+dsh-http-proxy+0.2.3-alpha.3.patch` | `upstream/V0.14.1` | 字节一致 |
| `@deepseek-ai+dsh-llm+0.2.3-alpha.3.patch` | `integration`，基于 BiSheng `71871496f42b53578e9143ac592a1a48b960fa08` | 已登记集成 SHA-256 `46a8dc3e049d764daa8260a42b9f63e4a2a4397a175b4346d4b20f05a4b63b9b` |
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
| `@deepseek-ai+dsh-web-frontend+0.2.3-alpha.3.patch` | `integration`，基于 BiSheng `71871496f42b53578e9143ac592a1a48b960fa08` | 已登记集成 SHA-256 `1b143c23b77a628d0520fd38b683ecbdf848331799809cabad78efeda866f8b3` |
| `@deepseek-ai+dsh-workspace+0.2.3-alpha.3.patch` | `upstream/V0.14.1` | 字节一致 |
| `@deepseek-ai+libreoffice-kit+0.2.3.patch` | `upstream/V0.14.1` | 字节一致 |
| `@deepseek-ai+node-addon-system+0.1.2.patch` | `upstream/V0.14.1` | 字节一致 |
| `@earendil-works+pi-ai+1.3.0.patch` | `upstream/V0.14.1` | 字节一致 |
| `node-pty+1.2.0-beta.15.patch` | `upstream/V0.14.1` | 字节一致 |
| `pnpm+10.34.5.patch` | `integration`，基于 BiSheng `71871496f42b53578e9143ac592a1a48b960fa08` | 已登记集成 SHA-256 `3bbd5dc880c85478ac6710603fb7f7b87e9efcbc02a7db82f585bfab03d0dacc` |
| `sherpa-onnx-node+1.13.8.patch` | `upstream/V0.14.1` | 字节一致 |
| `undici+8.12.4.patch` | `upstream/V0.14.1` | 字节一致 |

共 51 个 `.patch` 文件，其中 37 个与官方基线字节一致，14 个为已登记集成变更。

集成条目承接 alpha.3 与 DTT 运行时契约修复。它们必须在来源合同中逐项登记，不能通过删除文件、改写 baseline 或把所有文件标为官方同步来消除差异。

## Windows CI 平台归属修正

`test/packaged-layout.test.mjs` 中下游新增的两个 BISHENG Linux SUID 安装脚本测试迁至 `test/enterprise-linux-installer.test.mjs`。断言保持不变，Linux CI 明确执行；Windows 不执行 POSIX shell/权限用例，其余打包布局测试继续运行。原文件的精确 blob 记录随此搬迁更新，未扩大路径白名单。Windows CI 使用 PowerShell 和系统原生 tar，公共 generation 构建审批测试保持原样。本次未修改 upstream。
