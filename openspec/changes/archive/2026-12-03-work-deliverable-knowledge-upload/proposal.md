# Proposal

## Why

Work 模式目前只能检索企业知识空间，不能把本轮生成的交付物保存回知识空间。用户已经通过 `present` 明确声明的文件仍需要离开客户端手工上传，导致任务产物无法进入团队知识闭环。

本提案只修改 `bisheng-desktop` 客户端，复用平台现有知识空间接口，为 Work 主会话补齐“确认后保存交付物”的闭环；不改变 Chat、图像生成、代码工作台或 Bot，也不修改服务端 API 和数据模型。

## What Changes

- 在 Work 主会话增加两条共用同一保存流程的入口：
  - 用户明确表达“保存/上传/放入知识空间”时，模型在文件生成并完成 `present` 后生成保存确认卡。
  - 已 `present` 的文件卡片提供“保存到知识空间”手动入口，作为模型漏判或用户直接操作时的兜底。
- 第一版只允许保存当前 Work 会话中通过 `present` 声明且仍可访问的文件；模型入口默认选择当前轮次的交付物，不扫描工作区、不保存未声明文件、不监听后台新文件。
- 手动文件卡片入口可以保存当前 Work 会话内任意已 `present` 文件；模型显式指定时也可选择本会话更早交付的文件，但不得跨 Session。
- 保存目标独立于输入框的“检索空间”；只列出当前用户拥有 `upload_file` 权限的空间，第一版只保存到空间根目录。
- 当前 Work 会话内记住上次保存目标；每次保存仍需用户确认。会话结束、账号切换、目标空间失效或失去写权限时清理目标。
- Work surface 由客户端导航判定和宿主短期租约共同授权；保存路由、文件卡片动作和模型工具均要求有效租约，其他页面、Bot、代码工作台和子 Agent 不取得保存许可。
- 宿主读取本地文件并使用企业凭据调用现有上传和注册接口；Agent 与 Renderer 不接触企业凭据。
- 不覆盖同名文件，沿用空间级重名检测并生成 `name(N).ext`；按文件展示已保存待解析、解析中、待审批和失败状态。
- 只有注册到知识空间且非待审批才显示保存成功；解析状态只展示，不阻塞第一版完成。
- 当前会话没有 `present` 工具时（例如 `minimal` preset）保存能力显示不可用，不自动修改 preset，也不伪造交付物。
- 明确不包含：目标文件夹选择、跨 Work 会话记忆保存目标、服务端幂等键、来源字段或审批流程改造。

## Capabilities

### New Capabilities

- `work-deliverable-knowledge-upload`: Work 主会话交付物保存到企业知识空间的双入口、目标选择、确认、上传、注册和状态契约。

### Modified Capabilities

无。

## Impact

- `packages/dsh-desktop-enterprise/`：增加 Work 保存工具、可写空间读取、会话级保存目标记忆和保存流程编排。
- `packages/dsh-desktop-client-ui/client.js`、交付物卡片接缝和 `src/preload`：增加 Work surface 判定、短期租约桥、保存入口、目标选择、确认和状态展示。
- `src/main/enterprise/`：增加 surface 租约、受控分块上传、空间权限预检和现有上传/注册接口调用；保留凭据只在主进程的边界。
- 测试：覆盖模型入口、文件卡片入口、Work surface 租约、目标记忆失效、权限失败、重名、部分失败、`minimal` 无 `present` 和注册成功但解析中的状态。
- 依赖的现有平台接口：`/api/v1/knowledge/space/uploadable`、`/api/v1/knowledge/upload/{spaceId}`、`/api/v1/knowledge/space/{spaceId}/files`。
- 不修改 `bisheng` 后端或 `bingsheng-ee` 前端；目标环境接口能力、注册接口实际执行并表达审批是实施和上线前置条件。
