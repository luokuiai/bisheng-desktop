# Design

## Context

本设计对应 `proposal.md` 的 Why 和 `specs/work-deliverable-knowledge-upload/spec.md` 的要求，只修改 Desktop 客户端。

当前实现提供了以下可复用接缝：

- `present` 工具在成功调用后追加 `deliverables/presented` 会话事件，记录 `turn`、`callId` 和文件声明；文件内容不复制，只保存路径引用。事件最终持久化在 Session 日志中。
- `deliverables.file.actions` 已由交付物卡片为每个文件渲染，owner 提供 `actionUrl`，其中带有 `sessionId`、事件 `seq` 和文件 `index`。该槽当前只适合追加只读动作，不能直接传入绝对路径。
- `tool.call.toolview` 可以按工具名替换工具调用的通用展示，因此模型保存提案可以拥有专用交互卡，而不必复用工具审批或输入框审批界面。
- `packages/dsh-desktop-enterprise/work-resources.js` 已有主会话（`delegationDepth` 为零）和企业账号检查，但没有 Work surface 证明；`WorkResourceAccessory` 注册在全局 `conversation.input.accessory`，只收到 `sessionId`，因此不能仅凭 accessory 挂载签发保存许可。
- `packages/dsh-desktop-client-ui/client.js` 的导航状态可区分 `mode === 'work'`、`workspacePath === '/chat'`、`nativeWork`、`panelOpen` 和当前主 Work Session；Bot 使用 `/multi-agent-chat`，代码工作台和其他面板有独立路由。
- `standard`、`ptc`、`cordis` preset 挂载 `dsh-tool-present`，`minimal` preset 没有；`present` 不可用的会话必须禁用保存能力，不能假定交付物存在。
- `present` 事件可用 `sessionQuery.listEvents` 枚举，并用 `sessionQuery.readEvent` 按坐标读取；当前 turn 由 `sessionProjections.turnBoundary` 提供。`workspaceFiles.stat` 负责把 `present` 路径解析为当前 Session 工作目录下的文件。
- `src/main/enterprise/credential-broker.ts` 目前只接受 JSON 路由，企业凭据只在主进程使用。
- 平台已有 `GET /api/v1/knowledge/space/uploadable`、`POST /api/v1/knowledge/upload/{spaceId}` 和 `POST /api/v1/knowledge/space/{spaceId}/files` 两阶段接口。上传接口只校验登录和配额，注册接口才按目标根空间校验 `upload_file` 并执行目标环境当前的审批策略。

约束：

- 不新增或修改 `bisheng` 服务端 API、数据模型、审批流程和前端页面。
- 不把企业 cookie、access token 或其他凭据交给 Agent 或 Renderer。
- 不接受模型或 Renderer 传入任意本地路径；可保存文件必须由当前 Work 主会话的 `deliverables/presented` 事件解析得到。
- 第一版只写目标空间根目录，不读取或写入文件夹树。

## Goals / Non-Goals

**Goals:**

- 模型明确识别“保存/上传/放入知识空间”的意图，并在相关文件 present 后生成保存提案。
- 已交付文件卡片提供单文件手动保存入口。
- 两条入口复用同一个宿主保存编排、确认界面、目标空间选择和逐文件结果状态。
- 手动入口可保存当前 Work 会话内任意已 present 文件；模型未指定文件时默认当前轮次，显式指定时可选择本会话其他已 present 文件，但不能跨 Session。
- 保存目标按当前 Work 会话记忆，但每次仍要求确认。
- 用流式传输完成大文件上传，避免主进程把整个文件载入内存。
- 在现有平台响应基础上区分已注册、待审批、解析中、失败和取消，不伪造成功。
- 当前会话没有 `present` 工具时自动降级为不可用，不自动修改 preset 或伪造交付物。

**Non-Goals:**

- 不实现目标文件夹选择、目录树浏览或 `parent_id` 写入。
- 不实现跨 Work 会话或跨应用重启的目标记忆。
- 不扫描工作区寻找“可能想保存的文件”。
- 不为 `minimal` preset 自动注入 `present`，也不改变任何内置 preset 的插件组成。
- 不实现服务端幂等键、来源字段、审批状态订阅或上传对象清理任务。
- 不自动重试上传或注册，也不在失败后静默切换文件名或目标。
- 不覆盖同名文件，不提供覆盖确认流程。
- 不等待文档解析完成，不新增后台轮询任务。

## Decisions

### 1. 双入口共享一个保存协调器

模型入口和文件卡片入口都只产生“保存提案”，实际读取、上传和注册由同一个 Work 保存协调器完成。

- 模型调用 `bisheng_knowledge_save`，参数包括可选的文件路径列表和可选的目标空间名称提示。工具执行时先确认当前 Session 存在有效 Work surface 租约，再用 `sessionProjections.turnBoundary` 确定当前 turn，用 `sessionQuery.listEvents` 枚举本会话的 `deliverables/presented` 事件。未指定文件时只选择当前 turn 的已交付文件；显式路径先按当前 Session 工作目录规范化，再与 present 记录精确匹配，可命中当前 Work 会话内任意已 `present` 文件，但不得跨 Session，也不按文件名模糊搜索。
- Work system prompt 要求模型区分“未指定文件”和“指向本会话更早交付物”：前者省略路径并依赖当前 turn 默认值，后者显式传路径，不得把更早交付物误当成当前轮次默认值。
- `bisheng_knowledge_save` 按非并发安全工具处理，避免与同一轮的 `present` 并行执行时读取到尚未写入的 `deliverables/presented` 事件。
- 工具成功结果只返回可展示的文件坐标、文件名、数量、所属 turn 和可选的目标空间提示，不返回绝对路径和凭据。
- 工具本身不创建提案、不持有 surface token、不执行上传；它只返回已校验的坐标和展示信息。`tool.call.toolview` 在 Work surface 内取得 token 后调用 `prepare` 创建提案，再渲染保存确认卡。卡片为每个文件显示名称，提供目标空间选择、确认和取消。
- 文件卡片在 `deliverables.file.actions` 增加“保存到知识空间”动作。点击后把当前 `actionUrl` 交给宿主，不解析或提交绝对路径。
- 两种入口最终都调用同一组宿主接口：`prepare`、`spaces`、`save` 和结果流。

不采用 `conversation.approval.detail` 或 `ask_user_question` 作为保存确认，因为它们分别属于工具审批和对话问答语义，会把“保存业务确认”误表现为模型或工具审批。也不在模型工具中直接上传，否则模型会在用户确认前触发副作用。

### 2. 宿主以 Session 事件为唯一文件事实源

保存协调器只接受两类文件选择：

- 模型入口：当前 `sessionId`、`turn` 和 present 事件坐标。
- 卡片入口：交付物插件提供的 `actionUrl` 或等价的 `sessionId + seq + index`。

处理 `prepare` 时执行以下校验：

1. Session 仍存在且是 Work 主会话，`delegationDepth` 为零，不是子 Agent。
2. 请求携带当前 Work surface 租约的有效 token；非 Work 页面、Bot、panel、代码工作台、Chat 远程会话和子 Agent 不取得保存许可。工具只返回坐标，真正的 `prepare` 由持有 token 的确认卡发起。
3. 坐标对应的事件类型为 `deliverables/presented`，`index` 在 `files` 范围内。
4. 文件经 `workspaceFiles.stat` 解析为当前 Session 工作目录下的普通文件，不是目录或设备文件。
5. 文件存在、可读、大小有效；模型未指定文件时只能命中当前 turn 的 present 集合，显式路径可命中当前 Work 会话内任意 present 事件，但跨 Session 坐标直接拒绝。

`prepare` 在宿主内保存一次短期提案记录，记录规范化后的文件坐标、绝对路径、大小、修改时间、turn、会话对象、`connectionKey`、surface 租约 id 和可选目标空间。Renderer 只拿到不透明的 `proposalId` 和展示信息，拿不到绝对路径。提案在账号切换、Session 释放、surface 租约失效、过期或被新提案替换时失效。

保存时重新校验文件仍存在且未被替换；如果大小或修改时间变化，该文件失败并要求重新发起提案，不静默保存另一份内容。

不采用由 Renderer 传绝对路径、由 Agent 传任意路径或由宿主按文件名搜索的方案，因为这些方案无法证明文件来自当前交付记录。

### 3. Work surface 使用导航判定加宿主租约

`WorkResourceAccessory` 当前注册在全局 `conversation.input.accessory`，只收到 `sessionId`；仅凭组件挂载或 `sessionId` 不能证明当前渲染面是 Work 主会话。Host 也无法从 Session header 可靠推断 UI 模式。因此采用两层许可：

1. **客户端资格判定**：保存 accessory 和文件卡片动作只在导航快照同时满足 `mode === 'work'`、`workspacePath === '/chat'`、`nativeWork === true`、`panelOpen === false`，且 `sessionId` 是 `retainedBy.mainView > 0` 的当前主 Work Session 时启用。`/multi-agent-chat`（Bot）、代码工作台、其他 panel、Chat 远程会话和子 Agent 均不启用。
2. **宿主租约**：组件启用时通过窄 preload IPC 调用 `work-deliverable-surface.attach({ sessionId })`。主进程校验调用者是主窗口的 top frame webContents、`sessionId` 格式有效且企业账号已连接；随后签发不透明、短期的 surface token。租约绑定 `sessionId`、`connectionKey`、`webContentsId` 和过期时间（默认 30 分钟，Work surface 可见期间可续期）。Harness 保存路由在处理 `prepare` 时再绑定当前 Session 对象并校验 `delegationDepth` 为零。组件卸载、切换 Session、离开 Work、打开 Bot/panel、账号变化、`session/disposed` 或窗口关闭时立即 detach。
3. **保存链路复核**：`prepare`、`spaces`、`save` 和文件卡片动作都必须携带 token；Harness 保存路由通过受 capability 保护的 Broker 请求主进程复核 token、窗口、账号和租约过期时间，并自行确认 `sessionId` 对应同一个主 Work Session。模型工具不持有 token，只能通过 Broker 查询当前 Session 是否存在有效租约；没有租约时拒绝工具调用，不返回可用坐标或可确认卡片。所有失败路径 fail closed，不进入上传。

该许可用于阻止跨 surface、跨会话和误触写入，不作为主渲染进程被完全攻陷后的强隔离；企业 Chat 和 hosted app 使用独立 preload，无法调用该桥。不采用只靠 UI 隐藏按钮的做法，因为直接请求本地路由仍可能写入知识空间；也不把新的模式标记持久化进 Session header，避免把展示状态混入会话数据。

### 4. 保存目标使用独立的会话级记忆

保存目标与输入框“检索空间”完全不共享状态。

- `spaces` 操作通过主进程调用 `/api/v1/knowledge/space/uploadable`，返回 `{id, name, description}`；该列表就是可写空间候选。
- `spaces` 接受可选 `keyword` 并透传到平台，搜索时不以客户端已加载的前 200 条为全集；默认列表达到平台上限时，UI 必须提示通过搜索缩小范围。
- UI 只显示该列表中的空间，不根据检索选择、可见空间或名称猜测可写权限。
- 用户明确说出空间名称时，模型只传名称提示。宿主按名称在 uploadable 列表中匹配；恰好一个匹配时作为默认候选，零个或多个匹配时不预选并要求用户选择。
- 默认目标优先级为：本次用户明确说出且唯一匹配的空间名称 > 当前会话记忆目标 > 无预选。名称提示有歧义或无匹配时不回退到记忆目标，避免把用户本次指定误当成上次目标。
- 用户确认时，宿主按目标名称重新查询 uploadable 并匹配 id，避免默认 200 条截断造成误判；目标不再出现或 id 不匹配时中止保存并要求重新选择。
- 首版确认参数固定使用 `parent_id: null`，UI 不显示文件夹树。

目标记忆由宿主按 Session 维护：

- `Map<sessionId, { session, connectionKey, space: { id, name } }>`。
- 用户确认并通过确认时的可写性复检后记录目标；即使后续文件因网络或服务错误失败，也保留该有效目标。
- 每次保存仍展示确认卡，记忆目标只作为默认值。
- `session/disposed`、账号或租户变化、目标空间被删除、目标空间不再可写、目标列表无法刷新时清除对应记忆。
- 不使用 Renderer 的 `localStorage` 或全局设置保存，避免把“Work 会话内”扩大为跨会话记忆。

### 5. 两阶段保存与同名规避

每个文件独立执行以下阶段，文件之间不因一个失败而回滚：

1. 重新验证 present 坐标和本地文件。
2. 在目标空间根目录探测同名文件；服务端判重是空间级，不只看根目录。
3. 上传阶段：调用 `/api/v1/knowledge/upload/{spaceId}`，multipart 字段名为 `file`。
4. 注册阶段：调用 `/api/v1/knowledge/space/{spaceId}/files`，请求 `{ file_path: [uploadedPath], parent_id: null }`。
5. 校验注册响应，按文件生成结果。

同名处理：

- 优先按 `name.ext`、`name(1).ext`、`name(2).ext` 的顺序寻找可用名称。
- 探测失败（例如当前用户没有浏览权限）不阻断上传，但上传响应的 `repeat` 必须作为权威复核。
- `repeat=true` 时丢弃该临时对象引用，换下一个名称重新上传；最多进行三次重名轮换，之后将该文件标记失败。
- 注册阶段如果仍返回重复或没有可识别的新文件记录，不覆盖已有文件，该文件标记失败。

检测和轮换只用于实现“不覆盖同名文件”，不属于失败自动重试。

### 6. 文件字节走主进程受控流式转发

文件在宿主侧解析和校验后，以流的方式交给主进程，主进程使用企业凭据转发到平台。Renderer 和模型工具都不直接访问企业 cookie。

接口分为两类：

- JSON 控制请求：列出 uploadable 空间、注册已上传临时文件、查询空间信息。
- 二进制上传请求：Broker 接收 `application/octet-stream` 和受校验的文件名、空间 ID、会话上下文，主进程构造上游 multipart 流并直接转发，不把整个文件读成 Buffer 或 base64。

主进程在上传前：

- 校验 Broker capability、loopback 来源、请求方法、账户 epoch 和 `connectionKey`。
- 重新确认当前账号已连接且目标空间仍在 uploadable 结果中。
- 调用 `/api/v1/knowledge/space/{spaceId}/info` 获取 `X-Management-Tenant` 头所需的 tenant 信息。
- 校验文件名长度、路径分隔符和控制字符，不接受 Renderer 提供的任意路径。
- 对声明长度和实际流长度设置上限，流中断或超限时取消请求并向宿主返回可诊断错误。

不把文件读入 Renderer Blob 再上传；这样既避免大文件内存峰值，也避免把宿主路径和企业凭据带到 Web 页面。

### 7. 保存操作使用单一结果流

`save` 请求携带 `proposalId` 和用户确认的空间 ID，由宿主按顺序处理文件并通过 NDJSON 或等价流返回事件：

- `file-start`：开始一个文件，返回展示名称。
- `file-phase`：`uploading`、`registering`。
- `file-result`：`saved`、`pending_approval`、`failed` 或 `cancelled`，附带解析状态和脱敏错误。
- `done`：本次保存结束。

约束：

- 一次 Session 同时只允许一个保存操作；保存期间确认按钮禁用，其他入口显示进行中。
- 用户取消或关闭结果面时，宿主中止尚未开始的后续文件，并 abort 当前流；已注册成功的文件不回滚。
- 单个文件失败后继续处理后续文件，每个文件独立展示结果。
- 任何上传、注册或响应解析失败都不自动重试；用户需要重新发起保存。
- 注册响应没有可识别的新文件记录、状态含义不明确或出现重复行时，按失败处理，不把未知状态显示为成功。
- `approval_status=pending_review`、`is_pending_approval=true` 或等价待审批标记显示为“待审批”，不得显示为“已保存”。
- 已注册文件按注册响应展示解析状态；解析状态不阻塞 `done`，不启动后台轮询。未知解析状态显示为“已保存，解析状态未知”，保存完成状态仍以注册成功为准。
- 待审批状态只来自注册响应。客户端不根据空间类型猜测审批，也不伪造 `pending_review`；目标环境必须在其注册接口中执行并表达适用的审批策略。若目标环境存在审批策略但注册接口不返回待审批状态，该环境不满足本能力的上线前置条件。

### 8. 错误、兼容与降级

- uploadable 接口不可用、返回结构不兼容或当前环境无企业连接时，保存入口显示不可用和重试提示，不上传文件。
- 上传接口或注册接口返回非预期结构时，只标记当前文件失败；不切换到猜测字段或未授权接口。
- 账号切换、连接断开、Session 结束或目标空间权限变化时，取消进行中的保存并清理目标记忆。
- 保存入口打开前先通过宿主 capability 查询当前 Session 的 agent 工具视图；当前 agent scope 没有 `present` 工具时（当前 `minimal` preset 未挂载 `dsh-tool-present`），直接显示“当前会话不支持交付物保存”，不发起 `prepare`。`bisheng_knowledge_save` 同样返回 `PRESENT_UNAVAILABLE`，文件卡片动作不出现，系统不执行上传。不得自动把 `present` 注入 `minimal` 或改写 preset。
- `sessionQuery`、`sessionProjections` 或 `workspaceFiles` 不可用时同样 fail closed，显示可诊断错误，不扫描工作区或改用 Renderer 路径。
- 目标环境存在知识空间审批策略但注册接口未执行或未表达审批时，该环境不满足上线前置条件；客户端不得按空间类型推断审批，也不得把“无待审批字段”当作审批已通过。
- 宿主和 Broker 的错误信息只包含阶段、空间名称、文件展示名和可公开的服务错误；不包含 cookie、token、绝对路径或完整服务端响应。
- 首版不新增服务端幂等保证。注册失败后可能留下临时对象，此限制在 UI 文案和交付说明中明确，不通过客户端自动重试掩盖。

## Risks / Trade-offs

- **上传与注册不是原子操作** → 每个文件独立处理，注册失败明确显示失败；不自动重试，避免重复创建；首版接受可能留下孤儿对象的限制。
- **平台版本差异导致待审批字段不一致** → 将已知字段统一映射，未知或冲突响应按失败处理；上线前用目标环境做真实接口验收。
- **空间级重名探测可能因缺少浏览权限而失败** → 以 upload 返回的 `repeat` 为权威，最多换名三次；仍失败则明确报错，不覆盖。
- **uploadable 列表存在平台默认返回上限** → 搜索透传 `keyword`，确认时按目标名称重查；目标仍无法唯一定位时要求重新选择，不根据截断列表清除记忆。
- **保存操作依赖宿主内存中的 surface 租约** → 应用重启、切换页面或租约过期后需要重新进入 Work 保存，符合“当前 Work 会话内”的范围；租约是授权门禁，不承诺对已完全攻陷的主渲染进程提供强隔离。
- **`minimal` preset 没有 `present`** → 该 preset 下保存能力不可用并显示明确提示；不自动修改内置 preset，也不把普通文件路径伪装成交付物。
- **不复制文件快照** → 确认后文件被外部修改时拒绝该文件，避免保存与确认内容不一致；用户需要重新 present 或重新发起保存。
- **不轮询解析状态** → 保存结果只反映注册响应；解析失败可能在保存完成后才发生，以“解析状态未知/待解析”呈现，不扩大首版后台任务范围。
- **Broker 增加二进制路由** → 必须保留现有 JSON 路由限制、loopback 校验和 capability 校验，并只允许已认证的保存流使用；新增回归覆盖超限、中断和账号切换。
- **当前后端上传实现可能全量缓冲** → 客户端流式只保证主进程不持有完整文件；首版不承诺服务端内存或超大文件能力，必须用目标环境实际限制验收，未验证前不宣传端到端流式。
- **审批只由目标服务端执行和表达** → 同级 `bisheng` 源码的 `add_file` 当前存在未接部门上传审批的风险；本提案不修改后端，因此必须把“目标环境注册接口实际执行并表达审批”作为上线门禁。上线前验证接口是否按空间策略返回 `pending_review` 或等价状态；验证不通过时阻断发布，客户端不能替代服务端审批。

## Migration Plan

- 无数据迁移和服务端迁移。功能随客户端版本发布，按目标环境接口可用性自动降级。
- `present` 不可用的 preset（当前为 `minimal`）自动降级为保存不可用，不阻止其他 preset 使用本能力。
- 回滚时移除 Work 保存入口、模型工具和新增 Broker 路由即可；不修改既有知识空间数据，也不删除已保存文件。
- 首次上线前在开发 Profile 中使用真实企业连接验证 uploadable、上传、注册、审批响应、重名、`present` 不可用和目标空间失权流程；不能仅以本地 mock 通过作为发布条件。

## Open Questions

无阻塞问题。目标文件夹选择、跨 Work 会话记忆、解析状态轮询、服务端幂等和审批流程改造均明确留作后续能力。
