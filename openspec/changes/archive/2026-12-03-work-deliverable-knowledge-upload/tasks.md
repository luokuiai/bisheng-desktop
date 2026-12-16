# Tasks

范围固定：只修改 `bisheng-desktop`，不修改 `bisheng` 后端或 `bingsheng-ee` 前端。以下任务按依赖顺序执行，验证命令均在仓库根目录运行。

## 1. 契约与 Work Surface 边界

- [x] 1.1 定义保存提案、文件坐标、目标空间、逐文件阶段和结果的序列化契约，提供 `unknown` 输入校验、文件名安全校验和稳定错误码；在 `test/work-deliverables-contract.test.js` 覆盖畸形请求、非法文件坐标、控制字符文件名和未知状态，验证 `npm test -- test/work-deliverables-contract.test.js` 通过。
- [x] 1.2 在 `packages/dsh-desktop-client-ui/client.js` 用导航快照（`mode === 'work'`、`workspacePath === '/chat'`、`nativeWork`、`!panelOpen`、当前 `retainedBy.mainView > 0` 的 Session）判定 Work surface；通过 `src/preload` 新增窄桥在主窗口 top frame 与主进程之间 `attach`/`detach`，主进程维护绑定 `sessionId`、`connectionKey`、`webContentsId` 和过期时间的短期租约并签发不透明 token；在 `test/work-deliverables-surface.test.js` 覆盖非 Work 页面、Bot、panel、子 Agent、Session 释放、租约过期、账号切换和错误窗口，验证 `prepare`/`spaces`/`save` 与模型工具均 fail closed。
- [x] 1.3 在 `docs/bisheng-knowledge-enterprise-design.zh.md` 增加双入口、确认后写入、根目录限制、凭据边界和首版非目标，验证文档链接有效且 `git diff --check` 通过。

## 2. Present 事件解析与保存提案

- [x] 2.1 在 `packages/dsh-desktop-enterprise/work-resources.js` 显式注入 `sessionQuery`、`sessionProjections`、`workspaceFiles`、`sessions`、`tools` 和 `systemPrompt`；实现 `actionUrl` 和 `sessionId + seq + index` 两条解析路径，用 `sessionProjections.turnBoundary` 取当前 turn，用 `sessionQuery.listEvents`/`readEvent` 读取 `deliverables/presented`，并通过 `workspaceFiles.stat` 确认普通文件；在 `test/work-deliverables-resolver.test.js` 覆盖非 present 事件、越界 index、目录、缺失文件、跨 Session 坐标、伪造 `actionUrl`、当前 turn 默认集合和本会话跨 turn 显式路径，验证解析器只返回当前 Work 会话交付文件。
- [x] 2.2 实现短期保存提案存储，绑定 Session、`connectionKey`、文件坐标、绝对路径、大小和修改时间，并在账号变化、Session 释放、过期、替换和新提案时失效；在 `test/work-deliverables-proposal.test.js` 覆盖过期、文件大小或修改时间变化、旧账号和重复提案，验证失效文件不会进入上传阶段。
- [x] 2.3 在 `packages/dsh-desktop-enterprise` 注册受认证的 `prepare` 路由，要求 surface token，通过 Broker 让主进程复核租约、窗口、账号和过期时间，再由 Harness 复核当前 Session 身份后返回 `proposalId` 和不含绝对路径的展示数据；在 `test/work-deliverables-route.test.js` 覆盖无 token、过期 token、错误窗口、非法 body、超限 body 和正常 prepare，验证 Renderer 响应中没有本地绝对路径。

## 3. 模型入口与内联确认卡

- [x] 3.1 注册 `bisheng_knowledge_save` 工具，设置为非并发安全，支持可选文件路径列表和可选目标空间名称提示；默认选择当前 turn 的 present 文件，显式路径按当前 Session 工作目录规范化后精确匹配 present 记录，可命中当前 Work 会话任意 present 文件但拒绝跨 Session；`present` 不可用时返回 `PRESENT_UNAVAILABLE`，无有效 surface 租约时拒绝调用且不返回可用坐标；工具不持有 token、不创建提案、不上传；在 `test/work-deliverables-tool.test.js` 覆盖无交付物、未 present 路径、本会话跨 turn 路径、跨 Session 路径、`minimal` 无 `present`、无租约和模型结果不含绝对路径。
- [x] 3.2 在 Work system prompt 增加保存意图规则：只有用户明确要求保存、上传或放入知识空间时才提案；需要保存未交付文件时先调用 `present`，不得仅因生成文件自动保存；用户指向本会话更早交付物时显式传路径，未指定文件时才依赖当前 turn 默认值；`present` 不可用时明确告知不支持；在 `test/work-deliverables-prompt.test.js` 验证规则只在 Work 主会话注入且包含两个入口的一致性要求。
- [x] 3.3 用 `tool.call.toolview` 为 `bisheng_knowledge_save` 注册内联确认卡，卡片在 Work surface 内取得 token 后调用 `prepare` 创建提案，展示文件、可选目标空间、确认和取消；在 `test/work-deliverables-toolview.test.mjs` 验证无 token 不调用 `prepare`、无确认不调用 `save`、过期提案显示重新发起提示、错误结果不显示成功。
- [x] 3.4 将模型提案卡与共享保存确认组件接线，确保同一 Session 只保留一个有效提案并支持重新生成；在 `test/work-deliverables-toolview.test.mjs` 验证旧提案被替换且旧卡不能继续确认。

## 4. 文件卡片入口与共享确认界面

- [x] 4.1 在 `deliverables.file.actions` 注册“保存到知识空间”动作，仅 Work surface 且存在有效租约时可见，点击时把 `actionUrl` 原样交给宿主并携带 surface token；在 `test/work-deliverables-file-action.test.mjs` 覆盖 Work 可见、非 Work 隐藏、租约过期隐藏、动作不解析本地路径和点击后打开同一确认界面。
- [x] 4.2 实现共享保存确认卡/弹窗，打开前经宿主 capability 检查当前 agent 是否提供 `present`，显示待保存文件、目标空间选择、根目录说明、确认和取消，不提供文件夹选择；在 `test/work-deliverables-confirm-ui.test.mjs` 验证取消不发请求、未选目标不能确认、选择器只使用 uploadable 空间、`present` 不可用时不发 `prepare`。
- [x] 4.3 接入保存中、成功、待审批、解析中、失败和取消状态，禁用重复确认并保留逐文件结果；在 `test/work-deliverables-confirm-ui.test.mjs` 验证部分成功不回滚、单文件失败可读、未知解析状态不显示为失败或待审批。
- [x] 4.4 补齐中英文文案和无障碍语义，验证确认卡文件列表、目标选择、状态播报和关闭行为；在 `test/work-deliverables-confirm-ui.test.mjs` 与 `test/desktop-client-ui.test.ts` 相关断言通过。

## 5. 可写空间会话记忆

- [x] 5.1 实现 `spaces` 编排，通过主进程读取 `/api/v1/knowledge/space/uploadable`，透传可选 `keyword`，按名称提示做唯一匹配且零个或多个匹配时不预选；本次明确名称唯一匹配时优先于记忆目标，无匹配或有歧义时不回退记忆；在 `test/work-deliverables-route.test.js` 覆盖无空间、唯一名称、重名、提示优先级、超过 200 条时的服务端搜索、接口失败和空间失去 `upload_file`。
- [x] 5.2 实现 Session 级保存目标 `Map`，仅在用户确认且可写性复检通过后记录，在 `session/disposed`、账号变化、目标删除或失权时清除；在 `test/work-deliverables-memory.test.js` 与 `test/work-deliverables-save.test.js` 验证新会话不继承、同会话重开默认填入但必须再次确认、失败不清除已确认的有效目标。
- [x] 5.3 在确认 UI 加载空间列表、失败重试和失效目标提示，验证检索空间选择不影响保存目标；在 `test/work-deliverables-confirm-ui.test.mjs` 覆盖选择器隔离和记忆目标失权后的重新选择。

## 6. 主进程控制 API

- [x] 6.1 在 `src/main/enterprise` 增加 uploadable 列表、空间信息和注册文件的请求解析、企业 cookie 调用及响应校验，注册固定 `parent_id: null`；在 `test/enterprise-work-deliverables.test.ts` 覆盖非法空间 ID、畸形响应、权限错误和 tenant 头透传。
- [x] 6.2 在 `credential-broker` 增加 JSON 控制路由（含 surface 租约复核），复用 loopback、capability、方法和账户 epoch 校验，限制 body 大小并返回脱敏错误；在 `test/enterprise-credential-broker.test.ts` 覆盖无 capability、错误方法、超限 body、账号切换、过期租约和正常响应。
- [x] 6.3 在 `EnterpriseService` 增加保存相关方法并把 credential 约束限制在主进程，验证 Renderer/Harness 响应不包含 cookie、token、`file_path` 之外的绝对路径或上游原始敏感头；相关 `test/enterprise-service.test.ts` 断言通过。

## 7. 流式上传与同名轮换

- [x] 7.1 实现主进程流式 multipart 转发，按 `file` 字段构造上游请求，支持 Content-Length 校验、异步 chunk、客户端中断和上游中断，不把文件读成完整 Buffer；在 `test/work-deliverables-save.test.js` 与 `test/enterprise-work-deliverables.test.ts` 验证分块边界、空文件、超限、请求中止和上游失败。
- [x] 7.2 增加 Broker 二进制上传路由，只接受已认证能力、合法 surface token、合法文件名、合法空间 ID 和声明长度，阻断路径分隔符、控制字符、浏览器请求头及不匹配账号；在 `test/enterprise-credential-broker.test.ts` 覆盖伪造头、缺失/过期 token、超限、跨账号和中断清理。
- [x] 7.3 实现空间级同名探测和 `name(N).ext` 生成，上传 `repeat=true` 时最多换名三次，注册仍重复则失败且不覆盖；在 `test/work-deliverables-naming.test.js` 覆盖无扩展名、多点文件名、连续占用、探测失败后依赖 repeat 和三次后停止。
- [x] 7.4 实现宿主读取已校验文件并流式交给 Broker，用 abort signal 贯穿 stat、读取、上传和注册；在 `test/work-deliverables-route.test.js` 验证取消后不继续读文件、不提交后续文件，失败不自动重试。

## 8. 保存执行、结果与兼容降级

- [x] 8.1 实现单 Session 单保存操作、按文件顺序执行和 NDJSON `file-start`/`file-phase`/`file-result`/`done` 流；在 `test/work-deliverables-save.test.js` 覆盖部分失败继续后续文件、重复确认被拒绝、取消和账号切换中止。
- [x] 8.2 解析上传与注册响应，区分 saved、pending_approval、解析中、失败、重复和无法识别状态；只有识别到新文件且非待审批才为 saved，未知或重复不得显示成功，审批只按响应映射而不按空间类型推断；在 `test/work-deliverables-status.test.js` 覆盖 `pending_review`、`is_pending_approval`、status 冲突、缺失记录和畸形数组。
- [x] 8.3 UI 消费保存结果流并逐文件更新状态，显示“待审批”和解析状态而不阻塞完成；在 `test/work-deliverables-confirm-ui.test.mjs` 验证保存中禁用、结果顺序、成功文件保留和失败不自动重试。
- [x] 8.4 实现接口不可用、连接断开、空间失权、响应不兼容、`present` 不可用和 `sessionQuery`/`workspaceFiles` 缺失的降级与可诊断提示，严格禁止猜测字段或调用未授权写入路径；在 `test/work-deliverables-compat.test.js` 和 `test/enterprise-work-deliverables.test.ts` 覆盖各失败入口。
- [x] 8.5 更新 `docs/bisheng-knowledge-enterprise-design.zh.md` 的保存结果说明，明确注册成功即完成、待审批只由注册响应表达且不算成功、审批由目标服务端执行、解析不轮询、无服务端幂等和可能留下临时对象；验证文档描述与最终实现及测试一致，`git diff --check` 通过。

## 9. 集成与交付验收

- [x] 9.1 运行 `npm run typecheck` 和相关新增单测，确认类型检查覆盖 `src/main`、`src/preload`、`src/shared` 与 TS 测试，并将实际输出记录在交付说明。
- [x] 9.2 运行 `npm run build`，验证构建资源包含新增客户端入口和 Broker 路由，且没有把生成包误提交为源码。
- [ ] 9.3 使用开发 Profile 和真实企业连接完成端到端验收：Work 生成并 present 文件、模型识别保存意图、文件卡片手动保存、确认后上传、同名有界换名、目标空间失权、账号切换、租约过期、`minimal` 无 `present`、应用重启后的会话内记忆，并核对目标环境注册接口的审批策略和 `pending_review` 实际返回值；审批行为与客户端假设不一致或注册接口未执行部门审批时阻断上线并记录证据。
- [ ] 9.4 在 Windows 上验证包含空格/中文/多点的文件路径、上传中断、取消保存和注册失败，并用目标环境确认实际文件大小上限；确认错误提示不含凭据或绝对路径，且主进程没有整文件缓冲峰值，不把客户端流式误报为服务端端到端内存安全。
- [ ] 9.5 运行完整 `npm test` 和 `git diff --check`，确认没有修改 `bisheng` 后端或 `bingsheng-ee`，并列出未执行的平台/环境验收。

## Workflow follow-up

- 实现完成并通过评审后，再按 OpenSpec apply/archive 流程归档本 change。
