@AGENTS.md

本仓库（`luokuiai/bisheng-desktop` / TanTan-AI）为 `https://github.com/dataelement/bisheng-desktop` 的二级定制 Fork。

- 全局规则与优先约定：见 [AGENTS.md](AGENTS.md) 第 0 节。
- 边界治理、双层补丁与上游 Tag 同步 SOP：见 [docs/dtt-fork-sync-standards.md](docs/dtt-fork-sync-standards.md)。
- 上游 Tag 升级执行 Skill：见 [.agents/skills/upstream-tag-sync/SKILL.md](.agents/skills/upstream-tag-sync/SKILL.md)。
- 每次改动交付前必跑门禁：`npm run verify:dtt-boundary`。
