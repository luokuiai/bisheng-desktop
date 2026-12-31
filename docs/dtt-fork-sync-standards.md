# DTT 二级定制开发与上游 Tag 同步规范

本规范适用于 `luokuiai/bisheng-desktop`（TanTan-AI 产品定制仓库）的日常开发、架构边界治理，以及从上游商业底座 `https://github.com/dataelement/bisheng-desktop` 定期同步最新 release tag。

---

## 1. 三层 Fork 血缘与规则优先级

本仓库处于三层衍生链路的下游（Tier 2）：

- **Tier 0（开源底座）**：`dataelem/dsh-desktop`
- **Tier 1（商业上游）**：`https://github.com/dataelement/bisheng-desktop`（当前已合入基准 tag：`v1.4.2`，commit `71871496f42b53578e9143ac592a1a48b960fa08`，合入双父提交：`50f93858`）
- **Tier 2（DTT / TanTan-AI 定制下游）**：`luokuiai/bisheng-desktop`

> **优先级声明**：本文档及根目录 [AGENTS.md](../AGENTS.md) 顶部的「第 0 节」优先级**高于**根目录 `AGENTS.md` 第 1 节及之后承接自上游的 Tier 0→1 说明：
> 1. **同步上游方式**：从 `dataelement/bisheng-desktop` 合入新 tag **必须使用 `git merge --no-ff`** 保留真实双父合并历史，**严禁**对共享开发分支执行 `git rebase` 或用 squash 方式合入上游（避免丢失 `merge-base` 导致全仓撞车）。
> 2. **边界门禁入口**：DTT 日常改动与上游合入的强制门禁命令为 **`npm run verify:dtt-boundary`**（对应 [scripts/verify-dtt-boundary.mjs](../scripts/verify-dtt-boundary.mjs)），而非仅运行上游的 `verify:boundary`。

---

## 2. 四级目录边界与门禁铁律

所有文件变更由 [scripts/verify-dtt-boundary.mjs](../scripts/verify-dtt-boundary.mjs) 相对上游基准 tag（当前默认 `v1.4.2`，可通过 `DTT_UPSTREAM_BASE` 显式覆盖）做逐字节/Blob OID 机械校验，分为四级区域：

| 级别 | 涉及路径 | 规则与约束 | 升级上游 Tag 时的冲突处置 |
| --- | --- | --- | --- |
| **1. 绝对零漂移区** (`ZERO_DRIFT_PATTERNS`) | `patches/`<br>`packages/dsh-desktop-client-ui/`<br>`src/host/` | **严禁任何 DTT 修改**，也不允许登记 override OID。所有 UI 定制与补丁分别放入 `packages/dtt-desktop-ui/` 与 `patches-dtt/`。 | 遇到冲突直接 `git checkout --theirs` 整目录采纳上游版本。 |
| **2. DTT 自由迭代白名单** (`DTT_ALLOWED_PATTERNS`) | `packages/dtt-desktop-ui/`、`packages/dtt-desktop-enterprise/`、`patches-dtt/`、`.github/workflows/dtt-release.yml`（及白名单 CI/脚本）、`build/` 品牌与运行配置、`docs/`、`scripts/`、`test/`、`openspec/`、`.agents/`、`CLAUDE.md`、根构建配置（`package.json`、`electron.vite.config.ts` 等） | DTT 独占与允许演进区，无需登记 OID 即可迭代（需保持配套单测覆盖）。 | 与上游基本无重叠；仅在构建配置（如 `electron.vite.config.ts`）或 `package.json` 发生合并时检查接缝契约。 |
| **3. 共享企业层** | `packages/dsh-desktop-enterprise/` | 虽在白名单内但上游也会高频迭代。**新增独立功能必须优先放入 `packages/dtt-desktop-enterprise/`**；触及上游已有热点文件（`client.js`、`enterprise-service.ts`、`chat-view.ts`、`credential-broker.ts`、`index.js`、`enterprise-proxy.js`）时只保留 1–5 行薄 Hook/委托，不往原函数体堆叠业务逻辑。 | 仅人工合并极薄 Hook 接缝；趁合并时机把可外置逻辑迁往 `packages/dtt-desktop-enterprise/`。 |
| **4. 存量偏离账本** (`scripts/dtt-upstream-overrides.mjs`) | 除零漂移区和白名单外，已登记精确 Blob OID 的历史上游修改文件（如 `src/main/*`、`src/preload/*`、`src/shared/*`、`packages/dsh-desktop-office/*`、`AGENTS.md` 等） | 严格受精确 `git hash-object` OID 锁定。遵循**「只减不增」**原则：确需改动已登记文件时必须同步更新精确 OID、说明 `reason` 并配行为单测；能通过 P1/P2 收口或已被上游吸收的条目，立即消债并从账本删除。 | 逐条人工合并，刷新最终 OID；已还清或与上游一致的条目从 `DTT_UPSTREAM_OVERRIDES` 移除。 |

---

桌面端自行维护的 `packages/dsh-client-ui-source/` 和 `packages/dsh-web-frontend-source/` 属于第 2 区。`build/` 下的动画仅放行 `dsh-loader.gif`、`dsh-loader-dark.gif` 和 `startup-whale.gif`。`packages/vendor/` 仅放行 `README.md` 和当前锁定的 `luokui-ui-1.2.0-9f3637f2646b.tgz`。升级依赖时同步核对锁文件完整性值、归档文件名和门禁测试。

## 3. 日常定制扩展机制优先级（P1 → P5）

新增定制或修复缺陷时，必须严格按从高到低的优先级选择实现位置：

1. **P1（首选）— 独立插件与 Slot 接管/隐藏**：
   - 将前端 UI、菜单、模态框、命令扩展实现在 `packages/dtt-desktop-ui/client.js`；如需屏蔽上游 `dsh-desktop-client-ui` 的同名默认 UI 项，使用同 `id`/插槽的低优先级遮蔽或返回 `null` 的覆盖项（不直接改动 `packages/dsh-desktop-client-ui/`）。
   - 主进程/企业扩展同理优先放入 `packages/dtt-desktop-enterprise/`。
2. **P2（推荐）— 构建期模块级 `resolveId` 别名/包装**：
   - 通过 `build/bisheng-product.ts` 与 `electron.vite.config.ts` 的 `resolveId` 替换整模块，新模块内部再委托或组合原上游模块能力。
3. **P3（受控）— 极薄 Hook + 账本登记**：
   - 仅当 P1/P2 无法覆盖生命周期时，在上游文件中保留 1–5 行 Hook 调用，具体实现外置在 `packages/dtt-*`，并在 `scripts/dtt-upstream-overrides.mjs` 登记更新精确 OID。
4. **P4（最后手段）— `patches-dtt/` 最小补丁**：
   - 仅用于 P1–P3 无法触及的 `node_modules` 第三方/Harness 底层行为；必须同步更新 [patches-dtt/manifest.json](../patches-dtt/manifest.json)（`file`、`package`、`mode`、`sha256`、`intent`、`removalCondition`、`testFiles`）并配不依赖行号的行为单测。
5. **P5（禁止）— 红线禁区**：
   - 严禁修改三大零漂移区；严禁把 DTT 改动混入 `patches/`；严禁把业务代码大段插入上游函数体；严禁新增脆弱的源码字符串/正则替换；严禁将构建态脚本注入的产物打进补丁。

---

## 4. 双层补丁维护规范（`patches/` + `patches-dtt/`）

双层补丁由 [scripts/apply-patches.mjs](../scripts/apply-patches.mjs) 在 `postinstall` 阶段统一执行：

1. **幂等重放顺序**：
   - 若检测到 `node_modules/.cache/dtt-patches-applied.json`（或已有 DTT 覆盖补丁），先 `--reverse` 撤回 `patches-dtt/`；
   - Pass 1：应用上游只读 `patches/`；
   - Pass 2：应用 `--patch-dir patches-dtt`；
   - 写入当前 `patches-dtt/*.patch` 的 sha256 摘要标记文件。
2. **制作/重生成 `patches-dtt/` 补丁铁律**：
   - 只能在**干净 `npm ci` 且仅跑完 Pass 1（`patches/`）、尚未执行任何构建后脚本**（禁止跑过 `workspace:prepare`、`office:prepare`、`ppt:build`、`install-brand-assets.mjs`）的 `node_modules` 上生成 `patches-dtt/*.patch`；绝不允许从污染后的 `node_modules` 回写补丁。
   - 每次增删改 `patches-dtt/*.patch`，必须同步更新 [patches-dtt/manifest.json](../patches-dtt/manifest.json) 中对应条目的 `file`、`sha256`（`shasum -a 256` 计算）、`intent`、`removalCondition` 与 `testFiles`。

---

## 5. 从 `https://github.com/dataelement/bisheng-desktop` 合入最新 Tag 标准 SOP（8 步）

涉及具体升级操作时，亦可配合 Skill [.agents/skills/upstream-tag-sync/SKILL.md](../.agents/skills/upstream-tag-sync/SKILL.md) 执行：

1. **拉取上游 Tag 并量化影响面（只读评估）**
   - 从 `https://github.com/dataelement/bisheng-desktop` 拉取目标 tag；
   - 运行 `git diff --shortstat <当前基准tag>..<目标tag>`；
   - 对比新旧 tag 的 `package.json` 中 `version` 与 `@deepseek-ai/dsh-web-frontend` 等 `@deepseek-ai/dsh*` 核心版本，判断本次属于同 Harness 小步补丁还是跨 Harness 大版本升级。
2. **创建临时集成分支并发起无提交合并**
   - 从当前活跃 DTT 集成主干切出分支 `sync/upstream-<目标tag>`；
   - 执行 `git merge --no-ff --no-commit <目标tag>`（保留真实双父祖先，严禁 squash/rebase）。
3. **按四级边界优先级解冲突**
   - **零漂移区**：冲突时直接执行 `git checkout --theirs -- patches packages/dsh-desktop-client-ui src/host` 整块采纳上游；
   - **DTT 白名单区**：核对 `packages/dtt-*`、`patches-dtt/` 及 `build/bisheng-product.ts` 依赖的上游导出签名或路由约定是否变更；
   - **账本与企业共享区**：逐项解决 `scripts/dtt-upstream-overrides.mjs` 登记文件的冲突，能剥离外置到 `packages/dtt-*` 的借机消债；
   - **依赖与锁文件**：先合并 `package.json`，删掉 `package-lock.json` 冲突并用干净依赖安装流程重新生成锁文件，同时接受上游对历史废弃/冗余文件的删除。
4. **干净重装与双层补丁适配**
   - 执行 `rm -rf node_modules && npm ci`，确认 `patches/` 与 `patches-dtt/` 重放顺序无报错；
   - 若上游升级 Harness 版本导致 `patches-dtt/` 中某补丁失效：依据 [patches-dtt/manifest.json](../patches-dtt/manifest.json) 记录的 `intent` 和 `testFiles` 定位新包源码目标，在仅完成 Pass 1 的干净 `node_modules` 中重新生成最小补丁，并同步更新 `manifest.json`（含新版本文件名与 `sha256`）。
5. **刷新边界门禁基准与覆盖账本**
   - 更新 [scripts/verify-dtt-boundary.mjs](../scripts/verify-dtt-boundary.mjs) 中 `getDttUpstreamBase` 的默认 tag ref，并同步更新 [.github/workflows/dtt-verify-boundary.yml](../.github/workflows/dtt-verify-boundary.yml) 的基线 commit；
   - 用 `git hash-object <file>` 刷新 [scripts/dtt-upstream-overrides.mjs](../scripts/dtt-upstream-overrides.mjs) 的基准备注、保留修改条目的 OID，并删除已归零还清的条目；
   - 若默认基准 tag 断言发生变化，同步更新 [test/dtt-boundary-gate.test.mjs](../test/dtt-boundary-gate.test.mjs)，并复查 `electron.vite.config.ts` / `build/bisheng-product.ts` 的 `resolveId` 接缝。
6. **运行四级自动化验证门禁**
   - 依次执行：
     - `npm run verify:dtt-boundary`（确保 0 零漂移区改动、0 未登记 OID 漂移）
     - `npm run typecheck`
     - `npm run build`（在满足 [scripts/pack-web-runtime.mjs](../scripts/pack-web-runtime.mjs) 所要求 Node 版本的环境补充 `npm run web:pack`）
     - `npm test`（全量测试；若因高并发 CPU/Electron 竞争出现个别超时，须对失败用例文件执行 `npx vitest run --maxWorkers=1 <files>` 串行复跑，确认 0 真实功能失败）
     - `git diff --check`
7. **独立 Profile 真实用户冒烟清单**
   - 使用全新隔离 `userData` Profile 完成：冷启动与 `--safe-mode` 隔离校验（`profiles/node_modules` 未生成、DTT 样式数为 0、无未归属 IPC 报错）、品牌/About/浅深色主题联动、企业 PKCE 登录与模型/用量同步、嵌入式 Chat/广场/能力/知识空间、Work 实发对话与定制右键菜单/删除弹窗、Office/PPT 模式、后端 0 5xx / 0 Traceback。
8. **合并合入与安全回滚预案**
   - 保持真实双父 merge commit 合回开发主干，提交说明写清「目标 tag、Harness 版本变化、解决的冲突与消债项、实跑验证结果与未覆盖项」；
   - 若上线前发现严重回归，**只能**通过 `git revert -m 1 <merge-commit>` 回退，严禁 `reset` 抹除合并提交以防再次丢失 `merge-base`。

---

## 6. 日常开发每次交付前必跑最小校验

无论改动大小，提交/交付前均需运行并如实汇报结果：

```bash
npm run verify:dtt-boundary
npm run typecheck
npm test -- <受影响的单测文件；若改动 AGENTS.md / 边界脚本 / 账本，必跑 test/dtt-boundary-gate.test.mjs>
git diff --check
```
