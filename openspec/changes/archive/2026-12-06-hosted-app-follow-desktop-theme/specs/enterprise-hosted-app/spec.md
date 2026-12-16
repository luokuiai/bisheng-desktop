# Spec Delta

## ADDED Requirements

### Requirement: 托管应用接收桌面当前明暗主题

桌面客户端 SHALL 对所有 `/apps/{slug}` 托管应用统一下发当前已解析的明暗主题（`light` 或 `dark`），
无需应用声明或配置。应用首次呈现与整页加载完成时 MUST 收到当前桌面主题；桌面主题变化后，
应用在下一次呈现时 MUST 收到新值。同一主题的重复呈现 MUST NOT 触发重复投递。

#### Scenario: 桌面为深色打开应用

- **WHEN** 桌面主题为深色，用户从应用中心或应用广场打开托管应用
- **THEN** 应用视图 MUST 收到 `dark` 主题
- **AND** 客户端 MUST NOT 依据应用在浏览器中保存的偏好改写或阻断该投递

#### Scenario: 桌面会话内切换主题

- **WHEN** 托管应用显示期间，用户把桌面主题从深色切换为浅色
- **THEN** 客户端 MUST 在下一次呈现应用时投递浅色主题
- **AND** 未收到变化的界面 MUST NOT 让应用停留在旧主题

#### Scenario: 重复呈现同一主题

- **WHEN** 应用边界调整、窗口缩放或焦点变化触发多次呈现，而桌面主题未变
- **THEN** 客户端 MUST NOT 重复执行主题投递

#### Scenario: 应用识别桌面嵌入

- **WHEN** 桌面客户端向任一无障碍的 `/apps/{slug}` 托管应用投递主题
- **THEN** 投递脚本 MUST 在文档根节点标记该文档运行于桌面端
- **AND** 应用 MUST 能据此隐藏自身的主题切换、只在浏览器单独打开时显示

### Requirement: 托管应用主题投递保持隔离

客户端 SHALL 只向托管应用投递已解析的明暗值，MUST NOT 投递企业网页凭据、宿主调色板对象、
桌面 IPC 能力或宿主存储引用。投递脚本 MUST NOT 向应用注入模块页样式，MUST NOT 通过应用会话
读取或写入应用 `localStorage`。

#### Scenario: 应用请求代理路径外资源

- **WHEN** 托管应用尝试向所属应用代理路径以外发起请求
- **THEN** 客户端 MUST 继续拦截且不提供企业凭据
- **AND** 主题投递 MUST NOT 改变该判定

#### Scenario: 应用页面未监听主题信号

- **WHEN** 托管应用没有响应主题信号
- **THEN** 客户端 MUST 记录投递结果或失败，MUST NOT 阻塞应用加载或改变应用视图状态

#### Scenario: 知识文件预览

- **WHEN** 用户打开知识空间文件预览而非 `/apps/{slug}` 应用
- **THEN** 客户端 MUST 保持现有文件预览主题行为，MUST NOT 因本变更改变其投递内容或样式注入
