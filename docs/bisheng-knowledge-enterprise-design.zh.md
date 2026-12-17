# BISHENG Work 企业知识库 Connect 方案

## 2026-10-19 架构调整（优先于下文早期提案）

整体架构以 [Gateway 商业版整体架构](gateway-commercial-architecture.zh.md) 为准，[Gateway 评审页](design/bisheng-work-gateway-1.6.0.html) 保留概览：Gateway 按明确路由策略区分普通 API、DSH 和原有商业能力。所有 DSH 业务在网关转发前统一验证 token、session、授权、席位与对应功能 bit；历史 `/api/v1/dsh/**` 也必须纳入，不能落入普通透传。登录、刷新、注销与内部调用各有独立认证策略。

普通 v2 保留自身 Bearer / scope / ACL，不增加 Work 席位要求。DSH 知识入口完成网关准入后，以服务端专用服务账号及受控 `X-On-Behalf-Of` 委托复用当前 Bisheng v2；无需新建知识业务接口或为 v2 额外增加 HMAC。Bisheng 当前已实现统一 OpenAPI 身份与委托校验，下文关于默认操作员、user_id 代理缺口的描述属于旧源码观察，不再作为现状。

Gateway 原有 SSO、组织、治理等商业能力保留各自 License 与调用认证，不默认绑定 DSH 席位。共享授权读取与路由策略设施，不混同各功能权利。源站 DSH 接口必须验证可信网关调用；封堵旁路后才迁移业务端重复 introspect。以上仍为设计，未实现或部署。

修订：2026-10-15。状态：已明确产品方向，尚未实现、部署或安装包验收。

本文替代 2026-10-09 草案中按共享容量、解析包和调用包收费的设计。[HTML 评审文档](design/bisheng-work-gateway-1.6.0.html) 聚焦加密、签名与认证主线；本文保留详细技术背景。

## 1. 已确认的三个原则

1. BISHENG Work 通过企业插件使用 Gateway 接口访问 Bisheng 知识库；业务不从桌面绕过 Gateway 直连。
2. Gateway 维护企业购买的知识 API 权限 bit；企业有 API 权限且当前用户已分配有效 Work 席位，开通知识库连接能力。
3. Work 以 Connect 方式管理企业知识库连接：企业登录、选择可见空间、在会话中启用检索并打开来源引用。

Bisheng 的基础知识库和既有开源 API 继续保留。商业授权面向 Work 的企业 API 接入，不改变开源知识能力的性质。本期不设计知识专用席位、共享容量售卖、检索调用计费或商业结算账本。

## 2. 架构与职责

```mermaid
flowchart LR
  Connect[Work Connect / 企业插件] --> Broker[Electron main 凭据 Broker]
  Broker --> Gateway[Gateway 企业 API bit + 用户席位 / session]
  Gateway --> Adapter[Bisheng 可信员工身份适配]
  Adapter --> Knowledge[现有知识服务 / 资源 ACL / 检索]
```

- 企业插件：连接卡片、公开状态、空间选择、会话检索 tools 与引用展示。
- Electron main：保管和刷新凭据；固定操作白名单；取消旧账户请求。不向 renderer/模型暴露企业凭据。
- Gateway：每次业务调用验证企业 API bit、有效席位、session、API scope 与请求范围；传递可信员工身份并关联审计。
- Bisheng：按真实员工校验空间、目录、文件权限；执行检索和原有上传处理。企业购买不等于管理员数据权限。

同进程插件不是对抗本机管理员的安全沙箱。安全与商业准入在服务端执行，不能只靠 UI 隐藏。

## 3. 企业 API 权限 bit

建议名称 `WORK_KNOWLEDGE_API`，表示在 Work 中使用企业知识库 API 的权利。范围不扩大到所有普通 API。

- 企业购买权来自厂商签名 License 或可信商业控制面；普通企业管理员不能自行开启已购 bit。
- 管理员在已购范围内分配现有 Work 席位，不另建知识库席位池。
- bit 编号由 Gateway 注册域确认。新 `work_api_permission_bits` 域暂定 bit 0（mask=1）仅为设计，实施前检查占用与兼容。
- 旧 schema v2 没有 API bit：知识 API 默认关闭，原有基础席位与模型权限不自动改变。
- 客户端读取命名布尔投影，例如 `enterprise_api_enabled`，不自己解释原始 mask；避免 JavaScript 32 位运算截断。
- 新签名合同严格验证 issuer、audience、时间、部署/组织绑定和 revision；先升级 verifier，再发新 License。

```text
knowledge_connect_enabled = enterprise_api_bit_active
                         AND seat_assigned_to_current_user
                         AND seat_active
                         AND session_active

can_search = knowledge_connect_enabled AND scope.read AND Bisheng.read_acl
can_upload = knowledge_connect_enabled AND scope.upload AND Bisheng.write_acl
```

Gateway v1.6.0 内置基础 10 席位。沿用该基线时，已分配且有效的基础席位同样满足席位条件；企业仍须购买 API 权限。不得擅自增加“必须是扩容购买席位”的第三个条件。

API bit 有效期与席位有效性分别判断；撤权、到期和切企业后立即阻止后续业务调用，不能只等 access token 到期。

## 4. Connect 交互

路径：Connect → Bisheng 企业知识库 → 企业登录 → 校验 API bit 和席位 → 选择可访问空间 → 当前会话启用检索。

- 保持插件安装与入口可见；连接不可用时展示具体原因。
- 卡片展示企业、连接状态和已选空间；操作包括连接、管理连接与断开。
- 管理员统一配置企业 Gateway，用户不填写共享管理员 API key。
- 不同会话可以选择不同空间。已授权但未选空间时提示选择，不默认搜索全企业。
- `knowledge_search` 获取片段，Work 当前 Agent 生成答案；来源引用经 Gateway 重新鉴权。
- 可访问范围为：真实员工 ACL ∩ 当前会话启用空间 ∩ 本次请求空间。会话范围必须在服务端受约束，不能只写进 prompt。
- 断开、撤权、退出或切换企业后，取消在途请求、清理旧连接/范围并阻止旧响应。历史回答保留，来源访问重新检查。
- 不可用时不向 Agent 注册可执行的企业知识工具；已发出的调用仍由服务端最终拒绝。

本期先交付连接、检索和引用闭环。Work 主会话的交付物保存使用同一 API bit + 席位授权，并在保存前额外检查目标空间写权限；客户端保存链路已实现，真实企业环境与目标平台审批行为待验收。

### Work 交付物保存

- 两个入口共用同一套保存流程：模型在用户明确要求保存、上传或放入知识空间后调用 `bisheng_knowledge_save` 生成确认卡；已 `present` 的文件卡片提供“保存到知识空间”手动入口。Work 会把过程工具行折叠为零高度，因此新产生的保存提案由全局确认弹窗承载，不能依赖工具行内的卡片被发现。
- 只允许保存当前 Work 主会话中通过 `present` 声明且仍可访问的文件。模型入口默认选择当前轮次的交付物，显式路径可命中本会话更早的交付物，但不得跨 Session；不扫描工作区，不保存未声明文件。
- 保存目标只列出当前用户拥有 `upload_file` 权限的空间，与输入框的“检索空间”相互独立。第一版固定写入空间根目录，请求使用 `parent_id: null`，不提供文件夹选择。
- 保存必须在用户确认后执行。当前 Work 会话会记住上次确认并可写性复检通过的目标，但每次保存仍需再次确认；会话结束、账号切换、空间删除或失去写权限时清理记忆。
- Work surface 由客户端导航判定和宿主短期租约共同授权。`prepare`、`spaces`、`save` 和文件卡片动作都要求有效租约；Bot、代码工作台、其他 panel、Chat 远程会话和子 Agent 不取得保存许可。
- 宿主在会话内解析 `present` 文件并读取已校验的普通文件，再流式交给 Broker；主进程使用企业凭据调用上传和注册接口。Renderer 和模型不接触企业 cookie、token 或本地绝对路径。
- 当前 Agent 没有 `present` 工具时（例如 `minimal` preset），保存入口显示不可用并返回 `PRESENT_UNAVAILABLE`；客户端不自动注入 `present`，也不修改内置 preset。
- 首版不包含目标文件夹选择、跨 Work 会话或跨重启的目标记忆、服务端幂等键、来源字段、审批流程改造、解析状态轮询和自动重试。

## 5. 状态与界面

| 状态 | 展示 | 行为 |
| --- | --- | --- |
| 未登录 | 未连接 | 登录企业，不判断是否购买 |
| 企业无 API bit | 企业未开通知识库 API | 联系管理员，不请求企业知识数据 |
| 企业有 API bit，员工无席位 | 尚未分配企业席位 | 申请席位或联系管理员 |
| 有 API bit 和席位，无资源权限 | 已连接，暂无可访问知识库 | 申请数据权限，不提示付费 |
| 已授权但未选空间 | 待选择知识库 | 选择本会话范围 |
| 已授权且选择空间 | 已连接，已选 N 个空间 | 检索与引用 |
| 只读权限 | 检索可用、上传不可用 | 说明缺少目标写权限 |
| 当前 Agent 无 `present` | 交付物保存不可用 | 不注入 `present`，不伪造交付物 |
| 注册成功、待解析或解析中 | 已保存，解析中 | 不阻塞完成，不轮询解析状态 |
| 注册响应待审批 | 待审批 | 不算保存成功，审批由目标服务端执行 |
| API 权限到期或席位撤销 | 连接已停用 | 展示确切原因，不删除知识数据 |
| 网络或依赖异常 | 连接失败 | 重试，不误报未购买 |

## 6. 复用接口与鉴权缺口

本轮源码依据为 2026-10-15 本地 Bisheng main@3f2764198 及 2026-12-03 的 Desktop 实现；正式部署版本另查。Desktop 当前实际调用的 Work 知识接口如下：

- `POST /api/v1/knowledge/space/retrieve`：跨空间纯检索，返回片段，不调用 LLM。
- `GET /api/v1/knowledge/space/{spaceId}`：空间详情与可见性校验。
- `GET /api/v1/knowledge/space/uploadable?keyword=`：当前用户拥有 `upload_file` 权限的空间列表。
- `GET /api/v1/knowledge/space/{spaceId}/info`：空间信息及 `x-management-tenant`。
- `GET /api/v1/knowledge/space/{spaceId}/children`：空间内同名探测。
- `POST /api/v1/knowledge/upload/{spaceId}`：multipart 上传临时文件，字段名为 `file`。
- `POST /api/v1/knowledge/space/{spaceId}/files`：注册已上传文件，请求体为 `{ file_path, parent_id: null }`。

列表、文件列表和检索支持 user_id 代用户过滤；该参数不是身份凭证。上传及引用详情仍以配置的默认操作员执行。企业接入必须补齐统一可信用户适配，不向所有员工共享管理员/default_operator。

Gateway 暴露受控 Work 知识接口，内部优先复用 Bisheng 服务层。旧 token audience 为模型接口，不能不改 verifier 就直接授予知识权限。保留 v1 与版本化 Work API 合同，按各自 audience/scope 校验。

上传的专属流式 route 必须排除 v1.6.0 的 CacheRequestBody 和统一正文缓存事件；保留实际字节限制、背压、幂等与异步 ready 状态。现有配额仅作为运行保护，不作为本期商业收费条件。

## 7. 首期实施与验收

1. 固定 Gateway v1.6.0 基准，确认权限位注册域和签名合同迁移。
2. 实现 API bit + seat/session 的统一准入与 capabilities 拒绝原因。
3. 补齐 Bisheng 可信员工身份适配，复用资源列表、纯检索和来源权限服务。
4. 接入 Connect 插件、空间选择、会话范围与 knowledge_search。
5. 验证真实企业登录 → Connect → 检索 → 来源预览，以及 Work 交付物保存 → 上传 → 注册 → 结果展示。

验收组合：API bit 0/1 × 席位 未分配/有效/撤销 × ACL 无/只读/可写。分别检查 UI、工具可用性、Gateway 实际拒绝与 Bisheng 数据过滤。增加伪造 user_id、跨企业空间、未选空间、注销/切企业、撤权/到期、多副本和旧模型 token 用例。保存链路还需覆盖模型与文件卡片双入口、同名换名、空间失权、账号切换、租约过期、`minimal` 无 `present` 和注册接口实际审批返回。安装包、真实企业和目标平台验收另行报告。

## 8. 保存结果与限制

- 文件成功注册到目标空间即视为本次保存完成；解析仍处于待解析或解析中时显示“已保存，解析中”，不阻塞结果流结束。
- “待审批”只从注册响应的 `pending_review`、`is_pending_approval` 等明确字段映射，且不算保存成功。客户端不按空间类型推断审批，也不伪造待审批状态。
- 审批由目标服务端按空间策略执行。若目标环境的注册接口存在审批策略但不返回待审批结果，该环境不满足本能力上线条件。
- 解析状态只取注册响应，不启动后台轮询。未知解析状态显示“已保存，解析状态未知”，未知或重复注册记录按失败处理。
- 不覆盖同名文件。客户端按 `name.ext`、`name(1).ext` 的顺序探测，上传返回 `repeat=true` 时最多换名三次；仍重复或注册无有效记录则标记失败。
- 首版没有服务端幂等键，失败后不自动重试；用户需重新发起保存。注册失败可能留下未注册的临时对象，客户端不自动清理。
- 错误信息只包含阶段、空间名称、文件展示名和可公开的服务错误，不包含凭据、完整上游响应或本地绝对路径。
- 客户端实现已完成并通过相关单元测试；真实企业连接、Windows 文件路径、上传中断、取消保存、服务端大小限制和实际审批策略仍需在目标环境验收。
