# Tutorail 接口契约

本文定义本地应用 API、会话 SSE、Provider 连接操作和 Agent 工具行为。

[设计导航](README.md) · [产品需求](prd.md) · [架构设计](architecture.md) · [数据模型](data-model.md) · [评测与验收计划](validation-plan.md)

## 1. 范围

本文规定调用方可依赖的输入、输出、权限、时序与失败行为。应用命令与查询使用本机同源 HTTP JSON，客户端用 `fetch` 订阅会话 SSE。Agent 工具使用 TypeBox 定义参数，由执行边界校验业务约束。逻辑字段、错误码与投影见各节，工具 schema 的必填性与额外字段策略见 [§6.6](#66-工具-schema-约定)，其余待决的公开接口与行为见 [§9](#9-待决设计项)。

### 文档归属

- 应用 API 的路由、请求响应、错误、权限、SSE 投影与握手由本文定义。投影读取的持久事实和引用由[数据模型](data-model.md)定义。
- Provider 的连接操作、认证回执、模型请求和 usage 映射由本文定义。连接、设置和 usage 的持久字段见[数据模型](data-model.md#41-设置)。
- 工具的可用角色、输入、回执、业务校验和失败行为由本文定义。角色编排、服务进程、写入协调和 worker 运行方式见[架构设计](architecture.md)。
- 用户操作在 [§4.1](#41-逻辑操作) 定义公开边界。产品交互见[产品需求](prd.md)，跨记录一致性与故障恢复依据见[数据模型](data-model.md)。

## 2. 跨接口约束

- 会话、turn、entry、tool call 和 Job 都使用可关联的标识。前台提交按 `(sessionId, clientRequestId)` 关联原回执，工具结果按 `toolCallId` 关联调用。时间、持久 ID 和 `seq` 见[数据模型](data-model.md#43-transcript-entry)。
- 前台输入、计划变更和工具或 Job 的副作用以相应的持久记录为依据。传输投影可省略未获展示权限的字段。
- 错误和诊断省略 secret。失败使用 §2.1 定义的稳定错误 envelope，客户端和 Agent 依据 `retryable` 决定是否重试。
- Usage 只采用 Provider 实际返回或本地可可靠计算的信息。缺失值保持缺失，未知价格用 `unpriced`。

### 2.1 错误 envelope

HTTP API、Agent 工具和 Job 终态共用 `{code, category, retryable, userMessage, details?}`。`category` 取 `validation`、`conflict`、`not_found`、`permission`、`dependency` 或 `internal`。`code` 为稳定机器标识，取值见 [§2.2](#22-错误码)；`userMessage` 不含凭据或模型原始响应。`details` 仅包含经过 allowlist 的业务字段，不包含 Provider 原始响应。HTTP 响应的状态码取 400、403、404、409、500、502 或 503，具体每个 `code` 以 §2.2 的 HTTP 列为准；`—` 表示该码不作为 HTTP 响应，只出现在 `turn_settled.error` 与 `Job.reason`。`retryable` 是客户端重试的唯一依据。Job 和 `turn_settled` 保存同一错误对象中的 `code` 与 `userMessage`。

### 2.2 错误码

`code` 集合只追加，不重命名；客户端不解析 `userMessage`，只按 `code`、`category` 与 `retryable` 分支。`details` 只允许下表列出的字段，未列出的 `code` 必须省略 `details`。

| `code` | `category` | HTTP | `retryable` | 触发条件 |
| --- | --- | --- | --- | --- |
| `invalid_request` | validation | 400 | false | 请求体或工具入参不符合公开 schema，或缺少必填字段 |
| `answer_shape_mismatch` | validation | 400 | false | 作答字段与待答卡片类型不符 |
| `option_not_found` | validation | 400 | false | `selectedOptionId` 或 `selectedValues` 不属于该题选项 |
| `plan_invalid` | validation | 400 | false | Mermaid 子集解析失败，或节点、边端点、DAG 校验不通过 |
| `plan_node_not_found` | validation | 400 | false | `nodeId` 不在当前计划快照 |
| `step_not_found` | validation | 400 | false | `stepId` 不在当前会话的 step 记录 |
| `check_not_answered` | validation | 400 | false | `step_complete` 引用的 Check 尚未回答或已跳过 |
| `check_not_in_step` | validation | 400 | false | `step_complete` 引用的 Check 不属于该 step |
| `retest_target_invalid` | validation | 400 | false | `retestOfProblemToolCallId` 不属于本会话、不指向已创建卡片的 `problem` 调用、指向当前活动题，或与所指向原题的 `target` 不一致 |
| `evidence_invalid` | validation | 400 | false | `probe_done` 的证据引用不满足 `isLearnerAnswer` 或不属于本会话 |
| `source_unsupported` | validation | 400 | false | 文件类型、大小或粘贴文本超出允许范围 |
| `target_invalid` | validation | 400 | false | `problem.target` 的 `kind` 与 `id` 组合不合法，或引用不存在 |
| `argument_conflict` | validation | 400 | false | 互斥参数或条件字段同时出现，例如 `visual` 的 `image` 与 `pdf`，或 `conclude` 的 `retest=false` 与 `retestOfProblemToolCallId` |
| `idempotency_conflict` | conflict | 409 | false | 同一 `clientRequestId` 提交了不同内容 |
| `turn_active` | conflict | 409 | false | 会话已有运行中的 turn，`details.activeTurnId` 给出该轮次 |
| `interaction_pending` | conflict | 409 | false | 会话已有待答交互时，发起带新 `toolCallId` 的卡片调用（`problem` 已有活动题时按 `problem_active`）；或活动题卡片仍待答时发起 `conclude` 调用 |
| `interaction_not_pending` | conflict | 409 | false | 卡片已作答或已跳过 |
| `probe_already_done` | conflict | 409 | false | 同一 Teach 会话已成功交接 |
| `step_not_open` | conflict | 409 | false | 交互或结算的 step 已结算或不是当前开放 step |
| `step_already_open` | conflict | 409 | false | 当前计划已有开放 step 时发起带新 `toolCallId` 的 `step_start` 调用 |
| `problem_active` | conflict | 409 | false | 本会话已有活动题时发起带新 `toolCallId` 的 `problem` 调用 |
| `problem_not_open` | conflict | 409 | false | 本会话没有活动题时发起带新 `toolCallId` 的 `conclude` 调用 |
| `check_not_passed` | conflict | 409 | false | `step_complete` 引用的 Check 已回答但未通过 |
| `check_not_latest` | conflict | 409 | false | `step_complete` 引用的 Check 已回答，但不是该 step 最近一次已回答的 Check |
| `side_thread_parent_invalid` | conflict | 409 | false | 父会话不是 `teach` 或 `practice`，或侧线程嵌套 |
| `side_thread_anchor_invalid` | conflict | 409 | false | 锚点 entry 不属于父会话，或 `anchorStepId` 不对应父会话中的 `step_started`，或对应的 `step_started.seq` 大于锚点 entry 的 `seq` |
| `side_thread_return_invalid` | conflict | 409 | false | 接收方不是父会话，或 `sourceEntryIds` 为空、重复、不属于该侧线程 |
| `import_conflict` | conflict | 409 | false | 同一导入请求键提交了不同 source |
| `connection_in_use` | conflict | 409 | false | 删除连接时仍被模型槽引用，`details.slots` 列出占用槽位 |
| `job_not_settled` | conflict | 409 | false | Job 尚未结算，没有可读 outcome |
| `configuration_missing` | conflict | 409 | false | 模型槽、Provider 连接或搜索连接未配置 |
| `session_not_found` | not_found | 404 | false | 会话不存在或已删除 |
| `turn_not_found` | not_found | 404 | false | 该会话没有指定 `turnId` |
| `interaction_not_found` | not_found | 404 | false | `toolCallId` 不属于该会话或不是卡片调用 |
| `job_not_found` | not_found | 404 | false | Job 不存在，或不在调用方可见范围 |
| `outcome_not_found` | not_found | 404 | false | Job 没有已落盘的可读 outcome |
| `artifact_not_found` | not_found | 404 | false | artifact 不存在或不属于该 outcome |
| `source_not_found` | not_found | 404 | false | 来源记录不存在 |
| `capability_denied` | permission | 403 | false | 缺少或使用了无效的桌面能力凭据 |
| `origin_forbidden` | permission | 403 | false | Host 或 Origin 不在本机允许范围 |
| `path_not_authorized` | permission | 403 | false | 路径越界、未授权，或符号链接越过授权范围 |
| `tool_not_allowed` | permission | 403 | false | 工具不在当前角色的 allowlist |
| `web_target_forbidden` | permission | 403 | false | 目标是 loopback、私网、link-local、multicast、未指定或 metadata 地址 |
| `provider_auth_failed` | dependency | 502 | false | Provider 拒绝凭据或登录已失效 |
| `provider_rate_limited` | dependency | 503 | true | Provider 限流，可按其指示延迟重试 |
| `provider_unavailable` | dependency | 502 | true | 网络失败或 Provider 返回 5xx |
| `web_fetch_failed` | dependency | 502 | true | 网页读取超时、超出体积上限或被目标站点拒绝 |
| `interrupted` | dependency | — | true | 服务重启结算中断的 turn 或 Job；只出现在终态原因里 |
| `database_busy` | internal | 503 | true | SQLite 在等待窗口内仍处于忙状态 |
| `internal_error` | internal | 500 | false | 未归类的内部失败 |

只允许下列码携带 `details`。

| `code` | `details` |
| --- | --- |
| `turn_active` | `{activeTurnId}` |
| `connection_in_use` | `{slots: string[]}` |
| `option_not_found` | `{optionIds: string[]}` |
| `interaction_not_pending` | `{interactionStatus: "answered" \| "skipped"}` |
| `plan_invalid` | `{reason}`，取 `syntax`、`duplicate_id`、`duplicate_edge`、`cycle`、`self_loop`、`node_shape` 或 `endpoint` |
| `check_not_in_step` | `{stepId}` |
| `target_invalid` | `{kind}` |

`step_not_found` 与 `plan_node_not_found` 同属引用校验，返回 400；不要按名称把它归入 `turn_not_found`、`job_not_found` 等 404 资源族。

工具调用失败把同一个 `ErrorInfo` 写回 `tool_result`，HTTP 层与 Agent 层共用本表的 `code`。同码的 `userMessage` 可随界面语言变化。

## 3. 模块边界

| 调用边界 | 调用方可依赖的职责 |
| --- | --- |
| 客户端 → 本地应用 API | 按会话发起操作和订阅，读取经过授权的 UI 投影。凭据查询仅报告保存状态 |
| 学习编排 → Agent 工具 | 工具集与当前角色匹配，工具入参通过 schema、权限及业务门控后才可执行 |
| 应用 → Provider 适配器 | 按模型槽的连接和模型发起请求，获取流式输出、工具调用、usage 或依赖失败 |
| 应用 → 本地资料与 Job | 资料读取受授权路径约束。受理的后台工作返回同一运行的句柄，可查询、取消或重试 |
| 应用 → 启用的本地插件 | 按授予能力调用。插件输出须经验证，见 [§8](#8-外部与权限边界) |

应用内部的模块职责、部署和数据流见[架构设计 §2](architecture.md#2-部署与模块边界)。

## 4. 应用 API 与运行时交互

### 4.1 逻辑操作

| 操作 | 已确定行为或契约归属 |
| --- | --- |
| 创建会话 | `POST /api/sessions` 接受 `{clientRequestId, kind}`，`kind` 取 `teach` 或 `practice`，见[会话创建](#会话创建) |
| 发起或继续 turn | 会话内提交输入、停止和流式订阅见 [§4.2](#42-前台-turn-时序) 与 [§4.3](#43-会话-sse-订阅)。Teach 在会话内由 Prober 交接给 Teacher |
| 开启侧线程 | `POST /api/sessions/{sessionId}/side-threads` 接受 `{clientRequestId, anchorEntryId, anchorStepId?}`。父会话须为 `teach` 或 `practice`，锚点须是已落盘的父会话 entry；创建键同内容重试复用原 session，键相同但锚点不同返回 `409`。侧线程上下文只读读取锚点及此前记录，普通 turn 写入独立 Session |
| 带回侧线程结论 | `POST /api/sessions/{sessionId}/side-threads/{sideThreadSessionId}/return` 接受 `{clientRequestId, sourceEntryIds, summary}`。服务端校验父子关系、非空且不重复的来源 entry 都属于侧线程，并在主会话追加 `side_thread_return`。同键同内容复用原 entry，内容不同返回 `409`；该操作不启动模型 turn |
| 回答结构化交互 | 提问卡、quiz/explain 和 Practice problem 的作答按 `toolCallId` 关联原调用，并以新 turn 继续模型处理。请求、回执、显式跳过与等待策略见[结构化交互作答](#结构化交互作答) |
| 恢复或切回主线 | `GET /api/sessions/{sessionId}/events` 的快照重建该 Session 的 transcript、活动 turn 和待答交互。主会话快照列出 `sideThreads`，侧线程快照返回 `parentAnchor`。返回摘要不会回答或跳过主会话待答卡片，也不改变正在运行 turn 的模型上下文 |
| 设置与认证 | Settings 包含模型槽、角色模型/推理覆盖、上下文预算、模型和价格目录覆盖、研究连接、只读工具开关和调试开关。Provider 连接认证见本节的[连接与模型槽](#provider-连接与模型槽) |
| 查询、取消及重试后台任务 | 见 [§4.4](#44-后台-job-的运行与交付) |
| 临时引用资料 | 用户明确发起，用于当前会话或 Job。文件读取按授权路径执行 |
| 持久导入 | `POST /api/sessions/{sessionId}/imports` 接纳文件或粘贴文本，在同一 SQLite 事务创建 Import、Source 和首个 queued Job，返回 `{importId, sourceId, jobId, status}`。重复键同内容复用回执，内容不同返回 `409` |
| 纠错、拆分、合并图谱记录 | 由用户主动操作，公开请求、结果及依赖确认见 [§9](#9-待决设计项) |
| 用户主动删除 | 显式动作发起，作用于本机记录。报告影响范围和部分失败，按[持久模型的完整性约束](data-model.md#5-删除与来源贡献)清理来源贡献 |
| 导出、恢复、清空 | 属于首版，操作范围和回执见 [§9](#9-待决设计项) |

#### 会话创建

`POST /api/sessions` 接受 `{clientRequestId, kind}`，`kind` 取 `teach` 或 `practice`；侧线程只能从父会话创建，其他取值返回 `invalid_request`。服务端在会话行保存 `creationRequestId` 与 `creationInputDigest`；摘要的规范化对象、编码与样例见[数据模型 §4.2](data-model.md#42-学习会话)。

首次提交返回 HTTP `201` 和 `{sessionId, kind, title, createdAt}`，`title` 初始为「新会话」。相同键与相同 `kind` 重试返回 HTTP `200` 和原回执；相同键但 `kind` 不同返回 HTTP `409`（`idempotency_conflict`）。创建会话不接纳首条消息、不启动模型 turn；首个目标仍通过普通 turn 提交，并按[数据模型 §4.2](data-model.md#42-学习会话)的规则生成持久 `title`。

#### 侧线程

`POST /api/sessions/{sessionId}/side-threads` 接受 `{clientRequestId, anchorEntryId, anchorStepId?}`。父会话须为 `teach` 或 `practice`，侧线程不能嵌套。锚点必须是已持久化 entry；如提供 `anchorStepId`，该步骤必须存在于父会话，且其 `step_started.seq` 不大于锚点 entry 的 `seq`。成功返回 `{sideThreadSessionId, title: "新会话"}`。请求键保存为 `creationRequestId`；`creationInputDigest` 的规范化对象含 `kind`、父会话与锚点字段，编码见[数据模型 §4.2](data-model.md#42-学习会话)。首次提交返回 HTTP `201`，相同键和内容重试返回 HTTP `200` 和原 session，键相同但锚点不同返回 HTTP `409`。随后用普通 turn 提交操作发送首条目标消息。

侧线程普通 turn 和待答卡片遵循 §4.2 的接纳与结算规则，但活动 turn 和 pending interaction 仅在所属侧线程内互斥。主会话 turn 与侧线程 turn 可以同时进行。侧线程从父会话快照读取 `seq` 不大于锚点 entry 所属 `seq` 的记录；之后追加的主会话 entry 不进入该侧线程上下文。

`POST /api/sessions/{sessionId}/side-threads/{sideThreadSessionId}/return` 接受 `{clientRequestId, sourceEntryIds, summary}`。仅父会话可接收该侧线程的返回；`sourceEntryIds` 必须非空、无重复且全部属于侧线程，不满足时返回 `side_thread_return_invalid`。服务端按[数据模型 §4.2](data-model.md#42-学习会话)的摘要规则对 `sideThreadSessionId`、`sourceEntryIds` 与 `summary` 计算摘要，把请求键写入 `clientRequestId`、摘要写入 `inputDigest`、来源 entry IDs 与摘要文本写入父会话的 `side_thread_return` payload，不复制侧线程 transcript。首次提交返回 HTTP `201` 和 `{entryId}`；相同键、相同内容重试返回 HTTP `200` 和原 `entryId`，相同键但内容不同返回 HTTP `409`。返回摘要不启动模型 turn；用户之后可用普通 turn 继续主线。若父会话已有活动 turn，摘要按会话写入顺序落盘，但不注入已开始的模型上下文。

父会话快照的 `sideThreads` 给出 `sideThreadSessionId`、标题、创建时间和锚点。打开任一 session 的 SSE 路由时，快照恢复其独立 transcript、活动 turn、待答交互和任务；侧线程快照附 `parentAnchor`。删除侧线程会在同一事务中删除父会话引用它的 `side_thread_return` entries。删除父会话会级联删除全部侧线程及其 Jobs、outcomes、usage 和产物文件。

#### 持久导入

`POST /api/sessions/{sessionId}/imports` 接受 `{clientRequestId, source}`。`source` 为 `{type: "file", path, displayName?}` 或 `{type: "pasted_text", text, displayName?}`。服务端校验文件授权并计算内容哈希，粘贴文本保存为本地内容对象。成功后以 `{importId, sourceId, jobId, status: "queued"}` 返回 HTTP `202`，Import、Source 与首个 Job 在同一 SQLite 事务创建。同一 `clientRequestId` 和相同 source digest 复用原回执，digest 不同时返回 `409`。新的 request ID 表示显式重新导入。失败时不留下部分 Import 或 Job，进度从 session snapshot 的 `imports` 字段读取。

#### 结构化交互作答

待答交互以 `toolCallId` 标识。作答路由为 `POST /api/sessions/{sessionId}/interactions/{toolCallId}/answer`，请求为 `{clientRequestId, answer}`；`answer` 按卡片类型三选一。

| 卡片 | `answer` | 服务端行为 |
| --- | --- | --- |
| `probe`、`quiz` | `{selectedOptionId, reasoning?, confidence?}` | 按选项 ID 确定性判分；`reasoning` 与 `confidence` 只由 `probe` 保存为证据 |
| `recall`、`explain`、`problem` | `{text, confidence?}` | 保存回答作为会话证据；`confidence` 是学习者自报值，随作答保存；`recall` 与 `explain` 的评估由模型在后续助手消息中给出，`problem` 只记录推理 |
| `ask_user_question` | `{selectedValues: string[], customText?}` | 不判分 |

```text
AnswerInput
  | { selectedOptionId: string, reasoning?: string, confidence?: ConfidenceLevel }
  | { text: string, confidence?: ConfidenceLevel }
  | { selectedValues: string[], customText?: string }

ConfidenceLevel = "low" | "medium" | "high"
```

作答请求的 schema 校验外层 `{clientRequestId, answer}` 与上述三态并集；`answer` 与卡片类型的匹配属于受理顺序第 3 步的业务校验，返回 `answer_shape_mismatch`。

作答与跳过共用同一受理顺序，任一失败都不写入记录：

1. 相同 `clientRequestId` 已受理（含该会话的前台输入、作答、跳过与返回记录）且摘要相同，返回 HTTP `200` 和原回执；摘要不同返回 HTTP `409`（`idempotency_conflict`）。
2. 请求体不符合 schema，返回 HTTP `400`（`invalid_request`）。
3. 字段与卡片类型不符，返回 HTTP `400`（`answer_shape_mismatch`）；选项不属于该题返回 `option_not_found`。
4. 卡片已结算，返回 HTTP `409`（`interaction_not_pending`）。
5. 会话已有运行中的 turn，返回 HTTP `409`（`turn_active`）。
6. 在同一个写入事务中接纳新 turn，并把答案写为该 turn 的 `tool_result` entry，关联原 `toolCallId`；作答 turn 不写单独的 user message entry，`entryId` 是该 `tool_result` entry。返回 HTTP `202` 和 `{turnId, entryId}`，随后从持久记录重建模型上下文继续处理。跳过不启动 turn，写该 `toolCallId` 的 `tool_result`（`interactionStatus: "skipped"`，省略 `turnId`），返回 HTTP `200` 和 `{entryId, interactionStatus: "skipped"}`。

同键重放固定返回 HTTP `200`，正文为首次回执的正文；作答首次返回 `202`，跳过首次返回 `200`。

两种回执的 `entryId` 都是该 `tool_result` entry；作答的 `tool_result` 带新 turn 的 `turnId`，跳过的 `tool_result` 省略 `turnId`。作答摘要对 `{toolCallId, answer}`、跳过摘要对 `{toolCallId}` 按 RFC 8785 规范化后计算 UTF-8 字节的 SHA-256，以 64 位小写十六进制写入 `inputDigest`；`clientRequestId` 与 `inputDigest` 一并保存在该 entry 上。该键的会话级作用域见[数据模型 §4.2](data-model.md#前台-turn-的接纳与结算)。

`ask_user_question` 的 `selectedValues` 可为空数组，此时以 `customText` 作答；`selectedValues` 取所选项的 `value`，未提供时取 `label`，`customText` 保存学习者的自由输入。

普通文字新输入仍按 [§4.2](#42-前台-turn-时序) 先结算为 `skipped`，再接纳新 turn。待答交互不设自动等待超时：离开、断线或重启后保持待答，只有作答、跳过、新输入或删除会话才结算。

#### Provider 连接与模型槽

同一 Provider 可建立多个连接。Strong、Cheap、Vision 槽各自可选一个 `{connectionId, modelId}` 绑定，多个槽可复用同一连接。服务端校验绑定引用存在。`endpoint` 仅接受非秘密地址，内嵌用户名、密码、API key 等凭据的地址无效。

| 操作 | 已确定行为 |
| --- | --- |
| 创建与更换连接 | 服务端为新连接生成 UUIDv4 `connectionId`，用户提供 `displayName`。替换 API key 沿用原连接。更换 `providerId` 或 `endpoint` 时新建连接，由用户改绑模型槽，凭据仍各自归属原连接 |
| 获取认证入口 | 设置页按 `providerId` 读取 `[{action, scope}]`。API key 的 `configureApiKey` 作用于 `connectionId`；订阅或 CLI 的 `signIn`、`signOut` 作用于 `providerId`。免认证时返回空列表 `[]` |
| 管理 API key | 按 `connectionId` 保存、替换或删除密钥。面向 UI 的凭据查询对已有连接只返回布尔字段 `hasApiKey`。本机存有密钥时为 `true`，否则为 `false`。Provider 已撤销但本机仍保存的密钥同样返回 `true`，含义为「已保存密钥」 |
| 订阅或 CLI 登录 | 用户按 `providerId` 发起，适配器执行共享认证并报告 `signedOut`、`pending` 或 `signedIn`。`pending` 附浏览器或 CLI 的下一步操作提示。适配器确认成功后 UI 才显示「已登录」 |
| 退出订阅或 CLI 登录 | 按 `providerId` 调用 `signOut`。共享登录状态随 Provider 保存，不随单个 connection 删除 |
| 删除连接 | 有模型槽引用时返回 HTTP `409`，列出所有占用槽位并保留连接及凭据。解绑或改绑后删除连接和专用凭据。历史会话、usage 和 Provider 级共享登录保留。删除 Provider 的最后一个连接不自动 sign out |

认证结果与删除冲突的其余响应字段见 [§9](#9-待决设计项)，持久记录与凭据归属见[数据模型 §4.1](data-model.md#41-设置)。

### 4.2 前台 turn 时序

客户端为每次新提交生成 UUIDv4 `clientRequestId`，重发同一次提交时沿用。服务端在同一会话内串行判断，顺序如下。

| 顺序 | 条件 | 回执与后续行为 |
| --- | --- | --- |
| 1 | 相同 `clientRequestId` 已接纳，提交内容相同 | HTTP `200` 和原 `{turnId, entryId}`。运行中、结算后和重启后都复用原回执 |
| 2 | 相同 `clientRequestId` 已接纳，内容不同 | HTTP `409`（`idempotency_conflict`），保留原提交和回执 |
| 3 | 新键，已有运行中的 turn | HTTP `409`（`turn_active`），`details.activeTurnId` 给出该轮次。新输入留在界面草稿，由用户再次提交 |
| 4 | 新键，请求来自[结构化交互作答](#结构化交互作答)，会话有待答交互 | 服务端校验交互仍待答，在同一事务中接纳新 turn，并把答案写为该 turn 的 `tool_result` entry（带 `turnId`，关联原 `toolCallId`）；作答 turn 不写单独的 user message entry。返回 HTTP `202` 和 `{turnId, entryId}`，随后从持久记录重建模型上下文继续执行 |
| 5 | 新键，普通 turn 提交，会话有待答交互 | 服务端先将待答交互结算为 `skipped`（该 `tool_result` 省略 `turnId`），再按新 turn 接纳文字并继续模型处理。普通 turn 不携带作答字段 |
| 6 | 新键，会话空闲且无待答交互 | 输入、`clientRequestId` 和 `inputDigest` 一并持久化后，返回 HTTP `202` 和新 `{turnId, entryId}`，再开始模型工具循环。`entryId` 是刚保存的输入 entry 的 ID。客户端据回执显示「已接纳」，输出经 SSE 到达 |

判等使用首次接纳的 `inputDigest`。只改变 JSON 对象字段顺序仍匹配。文字、附件或卡片引用改变，或附件顺序改变，均视为内容不同。摘要算法与位置见[数据模型 §4.2](data-model.md#前台-turn-的接纳与结算)。保存失败时返回失败，已接纳的同键请求只复用原回执。两种情形都不会触发新的模型调用。`(sessionId, clientRequestId)` 在 transcript 层覆盖前台输入、作答、跳过和返回记录；同类型重放按各自受理顺序返回 `200` 和原回执，普通 turn 提交命中作答、跳过或返回记录时摘要必然不同，按第 2 步返回 `409`。比较规则见[数据模型 §4.2](data-model.md#前台-turn-的接纳与结算)。

正常结束记 `completed`，出现待答交互并结束模型执行时记 `waiting`，用户主动取消记 `aborted`，执行失败记 `failed` 并持久化 `ErrorInfo`。`waiting` turn 已结算且不占活动 turn。每个会话至多有一个待答交互；已有待答交互时，新的 `toolCallId` 卡片调用返回 `interaction_pending`；`problem` 已有活动题时优先返回 `problem_active`（见 §6.2 与 §7.2）。作答以新 turn 继续；跳过后不启动 turn，用户之后提交新 turn 时，服务端从持久记录重建原工具调用及其 `tool_result`，再处理新输入。进程重启时，服务端先为已接纳但未结算的 turn 补记 `interrupted`，并从 entries 恢复待答交互，再提供快照。每个 turn 以第一条持久化成功的 `turn_settled` 为准，已保存但未写完的助手消息保持 `partial`。前台与后台 entry 共享会话的持久顺序。

停止请求指定 `sessionId` 与 `turnId`。该会话无此轮次时返回 HTTP `404`。若仍在运行，请求取消并在终态落盘后返回 HTTP `200` 与 `{turnId, outcome}`。已结算的轮次和重复取消读取同一回执。正常完成或等待卡片先落盘时，停止回执分别为 `completed` 或 `waiting`。

### 4.3 会话 SSE 订阅

客户端用 `fetch` 订阅本机同源 `GET /api/sessions/{sessionId}/events`。路由中的 `sessionId` 限定快照与后续事件。关联 Job 按 `origin.sessionId` 归属。

1. 服务端在同一同步点登记订阅并取得一致的会话和关联 Job 快照。同步点前提交的状态体现在快照中，之后的更新按发生顺序暂存。
2. 首条 `snapshot` 为 `{session, jobs}`，形状见 [§4.5](#45-投影形状)。客户端用它替换此前同步状态。`session` 含 `entries`、`activeTurnId`、`pendingInteraction`、`currentPlan`、`imports`，以及主会话的 `sideThreads` 或侧线程的 `parentAnchor`。空闲或等待交互时 `activeTurnId` 取 `null`，仅为仍在运行的前台 turn 显示「停止」。快照与实时事件都隐藏尚未 `conclude` 的 Practice 解法及尚未作答的正确答案、解释、参考答案和判分要点，隐藏规则见 [§4.5](#45-投影形状)。
3. 快照发送完毕后，服务端依次发送暂存更新和其后的实时更新。例如，取快照时 Job 为 `running`、发送期间变为 `done`，客户端先收到 `running`，再收到 `done`。

每条连接的 `streamSeq` 从 `0` 开始逐条加一。客户端发现跳号后关闭该流，并从新连接的 `snapshot` 恢复。慢客户端的队列满时，服务端关闭该连接。用户仍查看会话时重新订阅，离开会话时主动关闭。这些操作仅影响订阅，其他订阅及前台 turn 和后台 Job 继续执行。重连重建已持久化状态，断线期间仅在内存的文本增量不补播。协调方式见[架构设计 §4](architecture.md#4-流式同步与恢复)。

快照中 `imports` 的 `progress` 与 `import_updated` 形状一致。`completedUnits` 是重试链最新 coverage 状态为 `complete` 的唯一 unit 数；`ratio` 仅在 `expectedUnits > 0` 时返回，计算为 `completedUnits / expectedUnits`。`sourceAvailability` 取 `available`、`missing`、`unreadable` 或 `changed`，在每次读取投影时计算。

#### SSE 事件格式

`event` 写事件名称，`id` 写十进制的连接内 `streamSeq`，`data` 写 JSON。首个 `snapshot` 的 `id` 为 `0`。[HTML 标准的 SSE 字段定义](https://html.spec.whatwg.org/multipage/server-sent-events.html#event-stream-interpretation)

| `event` | `data` | 调用方依赖的行为 |
| --- | --- | --- |
| `snapshot` | `{session, jobs}` | 用同一时点的状态替换现有同步视图 |
| `entry_committed` | `{entry, activeTurnId}` | entry 落盘后发送安全投影。客户端按 `entryId` 更新可见条目，以落盘内容替换同 ID 的预览，并用 `activeTurnId` 同步「停止」 |
| `text_delta` | `{turnId, entryId, partIndex, offset, text}` | `entryId` 与最终条目一致。`partIndex` 指定文本块，`offset` 为已有文本的 UTF-16 码元数。已有长度与 offset 相同时才追加。缺前文则等待同 ID 的 `entry_committed` |
| `tool_progress` | `{turnId, toolCallId, message}` | 更新对应调用的进度。该调用的 `tool_result` 随 `entry_committed` 到达后清除进度并显示结果 |
| `job_updated` | `{job}` | 与快照 `jobs` 的单项形状一致，客户端按 `jobId` 替换 |
| `plan_updated` | `{planId, nodes, edges}` | `plan_update` 事务提交后发送，完整替换当前计划地图 |
| `import_updated` | `{importId, sourceId, status, progress: {completedUnits, expectedUnits?, ratio?}, lastJobId, lastError?, sourceAvailability: SourceAvailability}` | Import 与 SourceCoverage 事务提交后发送，按 `importId` 替换会话中的导入状态。进度按唯一 unit 汇总，只有 `expectedUnits > 0` 时返回 `ratio = completedUnits / expectedUnits`。`sourceAvailability` 在读取投影时派生，不持久化 |

Job 投影的公共字段是 `jobId`、`kind`、`status`。`status` 取 `queued`、`running`、`canceling`、`done`、`error` 或 `aborted`。有已保存的可用结果才附 `outcomeId`，有错误时附稳定错误码和用户可读消息。客户端可通过 `GET /api/jobs/{jobId}/outcome` 读取成果。

任务已结算、原会话存在且成果可交付时，`delivery` 直接取字符串 `pending` 或 `delivered`。等待交付时取 `pending`，已有匹配的 `job_delivery` 落盘时取 `delivered`。其他情况省略 `delivery`。持久依据见[数据模型 §4.6](data-model.md#46-后台-job)。

已结算且待交付的 PDF Job 在 `snapshot.jobs` 和 `job_updated.job` 中使用同一形状，例如 `{"jobId":"j1","kind":"pdf","status":"done","outcomeId":"o1","delivery":"pending"}`。

### 4.4 后台 Job 的运行与交付

#### 首次派发

`research`、`pdf`、`visual` 与 `demo` 在 Job 以 `queued` 状态落盘后立即返回 `{jobId}`，随后由 worker 池调度为 `running`。保存失败时返回失败，任务不启动。并发或重复派发同一 `toolCallId` 只调度一次，后续请求始终返回首次运行，已结算或另有重试时亦然。

会话自动抽取在 `completed` 或 `waiting` turn 结算后触发，按 `(sessionId, turnId)` 去重，只提取 `agentRole=teacher` 且 `completion=complete` 的消息。`failed`、`aborted` 和 `interrupted` turn 不触发。导入请求使用 UUIDv4 `clientRequestId`，服务端对 source descriptor 计算 `inputDigest`。重复键与同内容复用 Import 和首个 Job；重复键但内容不同返回 `409`。用户主动重新导入同一文件时提供新键，创建新 `importId`。Import 的 `status`、`lastJobId`、`lastError` 和 coverage 汇总显示处理状态与进度。导入原文件按只读访问，删除 Source 不删除用户文件。文件身份和 locator 见[数据模型 §4.7](data-model.md#47-知识图谱记录)。

#### 取消与显式重试

用户按 `jobId` 取消。`queued` Job 直接结算为 `aborted`；`running` Job 先变为 `canceling`，worker 确认停止后才结算为 `aborted`，已保存的可用部分保留。若 `done` 或 `error` 先落盘，取消返回该终态。重复取消复用同一已保存终态。

已结算为 `error`、`aborted` 或仍可补做的运行，可由用户显式重试。新运行有独立的 `jobId`，`retryOfJobId` 指向该次重试的直接前驱。对同一运行的重复或并发重试返回同一个后继。如果后继还需重试，从后继发起。原成果与覆盖记录继续归原运行。

新运行核实输入同版且能核实前次实际完成范围时，只补缺口。输入已变或任一依据无法核实时，重新处理当前请求的全部范围。例如，同一份 10 页 PDF 的前 7 页成果和逐页记录均可核实时，只处理第 8–10 页。Job 状态和成果归属见[数据模型 §4.6](data-model.md#46-后台-job)，文件版本与续做身份见[数据模型的文件身份与续做](data-model.md#文件身份与续做)。

#### 应用重启

Renderer 重载和 SSE 重连不改变 Job 执行状态。本机服务重启或整应用退出后，`queued` Job 留在队列并重新调度；`running` 或 `canceling` Job 以 `error` 结算，原因码为 `interrupted`，不接管旧 worker。已完整落盘的 outcome 保留并自动补交付，未完成的运行由用户显式重试。解析 PDF 与图片的短生命周期子进程由本机服务监督，服务 IPC 通道断开时停止；结果提交校验 `jobId` 仍处于可写状态。交付只复用已保存的 `outcomeId`。

#### 结果交付

只有存在可用内容时才创建 `JobOutcome`，`completeness` 取 `complete` 或 `partial`。失败或取消且没有可用内容时只报告终态与原因。结算后的独立可用部分成果可交付，并说明已完成范围、缺口及原因。仅供后续处理的中间产物留在任务详情中。

可交付 outcome 落盘后，原会话追加 `job_delivery`。每个 Job 至多一条。写入失败只重试交付，复用 `outcomeId`，既有匹配记录视为已交付。确认原会话已删除时结束交付，并省略 `delivery` 投影。交付或补交付都不会触发模型调用。

客户端收到已落盘的 `job_delivery` 后调用 outcome 查询，在原会话展示摘要和产物引用，正在生成的前台回答继续。图片、演示及其他文件产物通过 `GET /api/jobs/{jobId}/artifacts/{artifactId}` 读取，返回登记的媒体类型和文件字节，权限与 outcome 相同。下一轮教学确有需要时，Agent 通过 `read_job_outcome(jobId)` 读取同一来源权限范围内的摘要、任务专属文本信息与产物引用。原会话删除时停止交付，删除其来源拥有的 Job、Outcome 和本地产物。运行、结果与权威 entry 的关系见[数据模型 §4.6](data-model.md#46-后台-job)。

### 4.5 投影形状

快照、实时事件和 HTTP 查询共用同一组安全投影。投影在每次读取时派生，不落盘，也不包含调用方未获展示权限的字段。

```text
SessionView
  sessionId: string
  kind: "teach" | "practice" | "side_thread"
  title: string
  createdAt: timestamp
  updatedAt: timestamp
  activeTurnId: string | null
  entries: EntryView[]
  pendingInteraction: PendingInteractionView | null
  currentPlan: PlanView | null
  imports: ImportView[]
  sideThreads?: SideThreadView[]
  parentAnchor?: ParentAnchorView
```

`snapshot` 的数据为 `{session: SessionView, jobs: JobView[]}`。`entries` 按 `seq` 升序给出该会话当前全部已落盘记录，客户端整体替换；快照即该会话的完整视图。主会话投影 `sideThreads`，侧线程投影 `parentAnchor`，两者互斥。

```text
EntryView
  entryId: string
  seq: integer
  turnId?: string
  type: EntryType
  createdAt: timestamp
  payload: MessageView | ToolCallView | ToolResultView | HandoffView
         | PlanUpdateView | JobDeliveryView | SideThreadReturnView
         | StepStartedView | StepSettledView | TurnSettledView
```

| `type` | `payload` |
| --- | --- |
| `message` | `{role, agentRole?, stepId?, content: ContentPart[], completion?}` |
| `tool_call` | `{toolCallId, toolName, params?: 卡片参数投影, plan?: {planId, nodeId, stepId}}`；非卡片工具省略 `params` |
| `tool_result` | `{toolCallId, status, interactionStatus?, answer?, grade?, reveal?, effectEntryId?, error?}` |
| `handoff` | `{strands: [{strand, assessment, evidenceQuality?, evidenceEntryIds}], summary?}` |
| `plan_update` | `{planId}` |
| `job_delivery` | `{jobId, outcomeId}` |
| `side_thread_return` | `{sideThreadSessionId, parentAnchorEntryId, sourceEntryIds, summary}` |
| `step_started` | `{stepId, planId, nodeId}` |
| `step_settled` | `{stepId, outcome}` |
| `turn_settled` | `{outcome, error?}` |

```text
ToolResultView
  toolCallId: string
  status: "ok" | "error"
  interactionStatus?: "answered" | "skipped"
  answer?: AnswerInput
  grade?: { correct: boolean }
  reveal?: { correctOptionId?: string, explanation?: string, referenceAnswer?: string, acceptanceCriteria?: string[], modelSolution?: string }
  effectEntryId?: string
  error?: ErrorInfo
```

内容块按 `type` 取文本、图片或文件，定义见[数据模型 §4.3](data-model.md#43-transcript-entry)。

`grade` 只由 `probe`、`quiz` 的确定性判分填写；`recall`、`explain`、`problem` 的评估出现在后续助手消息里，不写回原 `tool_result`。投影省略 `causedByToolCallId` 与 `evidenceToolCallId` 等内部关联字段，因果通过 `tool_result.effectEntryId` 指向。

```text
PlanView
  planId: string
  nodes: [{ nodeId: string, label: string }]
  edges: [{ from: string, to: string }]

PendingInteractionView
  toolCallId: string
  type: "ask_user_question" | "probe" | "recall" | "quiz" | "explain" | "problem"
  plan?: { planId: string, nodeId: string, stepId: string }

ImportView
  importId: string
  sourceId: string
  displayName: string
  status: "queued" | "running" | "canceling" | "partial" | "done" | "error" | "aborted"
  lastJobId: string
  progress: { completedUnits: integer, expectedUnits?: integer, ratio?: number }
  lastError?: ErrorInfo
  sourceAvailability: SourceAvailability

SideThreadView
  sideThreadSessionId: string
  title: string
  createdAt: timestamp
  anchor: { entryId: string, stepId?: string }

ParentAnchorView
  parentSessionId: string
  entryId: string
  stepId?: string
```

待答卡片只投影定位信息，题面从对应 `tool_call` entry 的 `params` 读取。每个会话至多一个待答交互，因此 `pendingInteraction` 为单值。

```text
JobView
  jobId: string
  kind: string
  status: "queued" | "running" | "canceling" | "done" | "error" | "aborted"
  outcomeId?: string
  error?: ErrorInfo
  delivery?: "pending" | "delivered"

JobOutcomeView
  outcomeId: string
  jobId: string
  kind: string
  completeness: "complete" | "partial"
  summary: string
  completedScope?: object
  gaps?: [{ scope: object, reason: string }]
  artifacts: [{ artifactId: string, name: string, mediaType: string, sizeBytes?: integer }]
```

`delivery` 只在任务已结算且成果可交付时出现，取值规则见 [§4.4](#44-后台-job-的运行与交付)。`JobOutcomeView` 不内联产物字节，读取走产物路由。

非卡片工具不投影原始参数，其效果由 `tool_result` 与 `effectEntryId` 表示。卡片工具的 `tool_call.params` 只投影作答前可见字段，且不随作答改变。

| 工具 | `params` 可见字段 |
| --- | --- |
| `ask_user_question` | `question`、`options`、`multiSelect` |
| `probe` | `question`、`options` |
| `recall` | `question` |
| `quiz` | `type`、`stepId`、`question`、`options` |
| `explain` | `stepId`、`question` |
| `problem` | `statement`、`mode` |

作答后追加的内容只经 `tool_result.reveal` 提供：`probe` 与 `quiz` 给 `explanation`、`correctOptionId`；`recall` 给 `referenceAnswer`；`explain` 给 `referenceAnswer`、`acceptanceCriteria`；`problem` 的 `modelSolution` 只由 `conclude` 的 `tool_result.reveal` 提供。`explain` 的 `acceptanceCriteria` 只在该交互 `interactionStatus=answered` 后出现，`skipped` 不提供 `reveal`。`problem.target` 不进入题面投影。隐藏以读取时的记录为准，不依赖客户端状态。

### 4.6 桌面桥接

Renderer 运行在无 Node.js 权限的沙箱页面中，桌面能力与带凭据的服务访问都只经 preload 暴露的 `window.tutorail` 提供；浏览器开发入口没有这个全局对象，客户端调用前须判空。接口固定为下表两项，签名如下；新增能力先更新本节，再由实现与测试跟进。

```ts
type TutorailBridge = {
  getAppInfo(): Promise<BridgeResult<{ version: string; platform: string }>>;
  getServiceStatus(): Promise<BridgeResult<{ state: "starting" | "ready" | "failed" }>>;
};
```

| 调用 | `capability` | 入参 | 结果 |
| --- | --- | --- | --- |
| `window.tutorail.getAppInfo()` | `app.getInfo` | 无 | `{version, platform}`，`platform` 取 Node.js 平台名 |
| `window.tutorail.getServiceStatus()` | `runtime.getStatus` | 无 | `{state}` |

桥接共用一个 IPC 通道 `tutorail:bridge`，主进程按 `capability` allowlist 分发。每次调用返回 §2.1 的结果信封：成功为 `{ok: true, value}`，失败为 `{ok: false, error}`，`error` 复用 §2.1 的 `{code, category, retryable, userMessage}` 且不新增错误码。未知 `capability`、`senderFrame` 不在本机服务源，或调用来自其他窗口时返回 `capability_denied`；主进程处理失败返回 `internal_error`。`userMessage` 不含异常消息、路径或令牌。

`window.tutorail` 的值契约与 `capability` 集合定义在 `src/shared/contracts/desktop-bridge.ts`。preload 在渲染环境中除 `electron` 外不加载其他模块，通道名与全局名以常量内联，并由测试核对与共享契约一致；该接口不透传 `ipcRenderer`、`invoke`、`require` 或任何 Node.js 对象。

Renderer 访问业务状态仍使用同源 HTTP API 与 SSE，不经桥接转发。主进程只为本机服务源、路径以 `/api/` 开头的请求注入 `x-tutorail-capability`；令牌只在主进程内存在，不进入 Renderer、页面 HTML、错误回执或日志。Renderer 自行发送的同名请求头被主进程覆盖。桌面 API 的 Host、Origin 与跨站写限制见 [§8](#8-外部与权限边界)。

## 5. Agent 角色与阶段门控

| 角色 | 专属工具 | 调用门控 |
| --- | --- | --- |
| Prober | `probe`、`recall`、`probe_done` | 目标明确后探测，证据不足时继续收集。无未答问题且 assessment 有依据后才交接 |
| Teacher | `plan_init`、`step_start`、`quiz`、`explain`、`step_complete` | 交接后规划，计划通过 DAG 校验。一次推进一个 reasoning step。Prediction 按步骤需要选择，创建后先于讲解。Check 在讲解后，失败先修复 |
| Practice | `problem`、`conclude` | 同一 Practice 会话同时最多一个活动题（定义见[数据模型 §4.3](data-model.md#43-transcript-entry)）；已有活动题时新的 `problem` 调用返回 `problem_active`，没有活动题时 `conclude` 返回 `problem_not_open`。结题后通过对话判断学习者是否表示继续 |
| 后勤 Agent | 对应后台能力 | 以 Job 返回结果，对失败和部分完成按 [§4.4](#44-后台-job-的运行与交付) 报告 |

`ask_user_question` 用于目标、偏好或方向的真实歧义。路径接受和 Practice 继续由 Agent 按自然语言识别，不作为程序级工具门控；Teacher 或 Practice 须先收到学习者明确表达的接受、调整或继续意图。Prober 与 Practice 可按 `enabledReadTools` 设置只读使用 `list_sessions` 和 `list_propositions`。Teacher 与 Practice 可按当前 session 的权限读取相关 Job outcome。完整角色 allowlist、文件与后勤工具的分配及模型能力声明见 [§9](#9-待决设计项)。

## 6. Agent 工具契约

表内字段是已知的逻辑形状；必填性、额外字段策略与 schema 版本见 [§6.6](#66-工具-schema-约定)。

### 6.1 学习者交互与探测

| 工具 | 逻辑入参 | 成功结果与业务约束 |
| --- | --- | --- |
| `ask_user_question` | `{question: string, options?: [{label, value?, description?}], multiSelect?: boolean}` | 创建提问卡，等待学习者回应并以关联工具结果写回原会话；卡片门控见 §7.2 |
| `probe` | `{question: string, options: [{id: string, label: string}], explanation: string, correctOptionId: string}` | 选择题。服务端按 ID 判分。回答为 `{selectedOptionId: string, reasoning?: string, confidence?: ConfidenceLevel}` |
| `recall` | `{question: string, referenceAnswer: string}` | 自由回忆题，按含义参照参考答案。参考答案作答前不进入客户端投影。回答为 `{text: string, confidence?: ConfidenceLevel}` |
| `probe_done` | `{assessment}`，逻辑形状见[Probe assessment](data-model.md#43-transcript-entry) | 校验 `assessment` 枚举和 `strands` 中每项的 `evidenceEntryIds`。存在无效引用时整次交接失败。成功写入唯一的 `handoff`，重复交接返回错误 |

Prober 上下文只提供满足 `isLearnerAnswer(entry)` 的可引用回答 ID。该谓词只接受用户消息或带 `interactionStatus=answered`、非空学习者答案并引用本会话有效 `toolCallId` 的工具结果；跳过和错误结果不算回答。非空证据引用必须属于同一会话。空数组仅表示该 strand 未测，评估须保留为 `untested`。Assessment 取 `demonstrated`、`misconception` 或 `untested`；`evidenceQuality` 单独标记 `reasoned` 或 `guess`。`confidence` 是可选的学习者自报值，取 `low`、`medium` 或 `high`，缺失时保留缺失，自报值与掌握判断分开。

`probe` 与 `quiz` 的选项 ID 在题内唯一。`correctOptionId` 必须指向一项，提交的 `selectedOptionId` 由服务端校验并按 ID 确定性判分。作答前，客户端投影不得包含 `correctOptionId`、`referenceAnswer`、`modelSolution` 或解释。作答后，服务端将答案和判分写入关联 `toolCallId` 的 `tool_result`，并向客户端投影判分及允许展示的解析。自由回忆由模型在作答后结合服务端保存的参考答案评估。

### 6.2 计划、教学检查与 Practice

| 工具 | 逻辑入参 | 成功结果与业务约束 |
| --- | --- | --- |
| `plan_init` | `{mermaid: string}` | 按下方 Mermaid 子集解析并校验节点、边端点和 DAG。变更当前计划时保存规范化 DAG；事务提交后更新 session snapshot 并发送 `plan_updated`。失败时原计划仍有效。幂等边界见 [§7.2](#72-幂等性与副作用) |
| `step_start` | `{nodeId: string}` | 同一 `toolCallId` 重试复用原结果。新的调用先按[数据模型 §4.3](data-model.md#43-transcript-entry)判定：entries 显示旧计划遗留的未结算 `step_started` 或多条未结算的 `step_started` 时返回 `internal_error`，不写新记录；当前计划已有开放 step 时返回 `step_already_open`，不写新记录。然后校验当前计划节点，创建 `stepId` 并返回 `{stepId, planId, nodeId}` |
| `quiz` | `{type, stepId: string, question: string, options: [{id: string, label: string}], explanation: string, correctOptionId: string}`，`type` 为 `predict` 或 `check` | 服务端按 ID 判分。正确答案与解释在作答前不进入客户端投影。学习者以结构化答案操作回应，服务端记录结果并返回判分与 reveal |
| `explain` | `{stepId: string, question: string, referenceAnswer: string, acceptanceCriteria?: string[]}` | 自由回忆检查。参考答案和判分要点作答前不进入客户端投影，回答作为当前 step 的学习证据 |
| `step_complete` | `{stepId: string, checkToolCallId: string}` | 服务端先确认该 step 存在且仍是当前开放 step；不存在返回 `step_not_found`，已结算或不是当前开放 step 返回 `step_not_open`。然后验证引用的 Check：不属于该 step 返回 `check_not_in_step`；尚未回答或已跳过返回 `check_not_answered`；已回答但不是该 step 最近一次已回答的 Check 返回 `check_not_latest`；已答但未通过返回 `check_not_passed`。错误的选择题答案不能结算为 `passed`。自由回答的通过判定由 Teacher 作出，并记录引用的 Check 调用 |
| `problem` | `{statement: string, mode: "calculation" \| "explanation" \| "debugging" \| "design", target?: {kind: "goal" \| "proposition" \| "topic", id?: string}, modelSolution: string}` | 同一 `toolCallId` 重试按 §7.2 复用原结果（成功时为原卡片）；新的 `problem` 调用先校验本会话没有活动题，已有活动题时返回 `problem_active`，不创建卡片。该调用的 `toolCallId` 即题目身份，不另建题目实体。`target` 供内部选题和复测使用，不投影到题面：`goal` 的 `id` 取承载该目标的 Teach 会话 `sessionId`，`proposition` 的 `id` 取 `propositionId`，`topic` 省略 `id`；服务端校验 `goal` 与 `proposition` 的引用存在；`topic` 带 `id` 或 `goal`/`proposition` 缺 `id` 时返回 `target_invalid`。仅在 `conclude` 后可展示 `modelSolution` |
| `conclude` | `{outcome: "solved" \| "not_solved" \| "abandoned", verdict: "independent" \| "assisted" \| "incomplete", rung: 0 \| 1 \| 2 \| 3, missClass: "retrieval" \| "discrimination" \| "execution" \| "concept_structure" \| "unknown" \| "none", retest: boolean, retestOfProblemToolCallId?: string}` | 同一 `toolCallId` 重试复用原结果。新的 `conclude` 先按[数据模型 §4.3](data-model.md#43-transcript-entry)判定活动题；没有活动题返回 `problem_not_open`。活动题的卡片仍待答（`tool_result` 不存在）时返回 `interaction_pending`，不结束活动题。然后校验 retest 字段：`retest` 表示本题需在此后复测；`retestOfProblemToolCallId` 表示本题复测的是哪一题，指向原题 `problem` 调用的 `toolCallId`（该调用须已创建卡片），不得指向当前活动题；存在时当前活动题的 `target` 须与原题的 `target` 一致（均取各自 `problem` 调用的原始参数）：两者都省略 `target` 时视为一致；否则 `kind` 必须相同，且 `id` 同时省略或取相同值。不合法返回 `retest_target_invalid`。`retest=false` 时不得提供 `retestOfProblemToolCallId`，同时提供返回 `argument_conflict`。校验通过后结束当前活动题并记录判读。`rung` 是已用最高提示层级，正确且无误解时 `missClass` 为 `none` |

活动题与开放 step 的判定见[数据模型 §4.3](data-model.md#43-transcript-entry)；entries 显示多条未结题，或存在旧计划遗留的未结算 `step_started`、当前计划下多条未结算的 `step_started` 时，按 `internal_error` 处理。

接纳 Teacher 的 `quiz` 或 `explain` 时，由服务端解析当时有效的 `{planId, nodeId, stepId}` 并写入交互记录；`stepId` 不存在返回 `step_not_found`，已结算或不是当前开放 step 返回 `step_not_open`，旧计划遗留的未结算 step 按上方 `internal_error` 规则处理。服务端维护原始题目参数与客户端安全投影。结构化答案提交后，`tool_result` 记录答案及服务端判分；自由回答由模型结合服务端保存的参考答案评估。通过的 Check 结算 step 为 `passed`。重规划时开放 step 结算为 `superseded`。自由回答与结题 verdict 保留为会话证据，图谱仅接收有来源的知识命题与推理关系。

`plan_init` 接受以下 Mermaid 子集。

```mermaid
flowchart TD
  A["Label A"]
  B["Label B"]
  A --> B
```

只接受 `flowchart TD` 或 `graph TD`、节点声明 `ID["label"]` 与 `ID --> ID`。ID 匹配 `[A-Za-z][A-Za-z0-9_-]*`，label 为纯文本。拒绝重复 ID、重复边、边端 label、其他节点形状、subgraph、样式指令、自环和环。规范化按 ID 和 `(from,to)` 排序，节点 label 参与同图比较。PlanSnapshot 只存规范化 DAG，原 Mermaid 留在 tool_call payload。

结构化交互的作答、显式跳过与等待策略见[结构化交互作答](#结构化交互作答)。待答交互跨重启保留，只接受一次最终答案。普通文字新输入会先将其结算为 `skipped`。跳过事件、输入接纳和 tool result 由同一会话写入器串行保存。回答新 turn 的模型视图按原 `toolCallId` 补齐工具结果后继续。

### 6.3 只读查询工具

| 工具 | 逻辑入参 | 结果 |
| --- | --- | --- |
| `list_sessions` | `{}` | 只读返回 `sessionId`、持久 `title`、类型和时间。title 首次由学习目标消息生成 |
| `list_propositions` | `{sessionId: string}` | 只读返回 provenance 经该 session 的 Teach Source 或该 session 接纳的 Import Source 支持的命题 |
| `read_job_outcome` | `{jobId: string}` | 只读返回 outcome 类型、完整性、摘要、已完成范围、缺口、任务专属文本信息与不透明产物引用。仅可读取当前 Agent 所属会话或来源授权的 Job |

不可用或为空时，说明状态并回到当前会话证据。命题存在仅表示图谱记录。标识语义、分页、结果投影及其他图谱读取能力见 [§9](#9-待决设计项)。

### 6.4 本地文件工具

| 工具 | 逻辑调用 | 结果 |
| --- | --- | --- |
| `read` | `read(path)` | 授权文件的只读片段，受类型及长度限制 |
| `ls` | `ls(path?)` | 授权目录的目录项 |
| `find` | `find(query, path?)` | 授权范围内匹配的文件 |
| `grep` | `grep(pattern, path?)` | 授权范围内的匹配行 |

服务端按允许目录、文件类型与读取限额校验。路径穿越和符号链接也须经过授权边界。文件内容仅作为待分析材料，权限始终由用户授权和程序校验决定。PDF 扫描页无 OCR、解析损坏或超预算时，返回实际覆盖或失败状态。

### 6.5 后台任务工具

| 工具 | 逻辑入参 | 结果与约束 |
| --- | --- | --- |
| `research` | `{question: string, context?: string}` | 交付 brief 和来源 URL。未配置搜索能力时报告缺失。搜索和读取已知 URL 是两项能力，URL 读取按 §8 公网地址与逐跳重定向规则校验 |
| `pdf` | `{path: string, question: string}` | 交付 brief 与页码或来源线索。遵循文件授权与无 OCR 边界 |
| `visual` | `{brief: string, image?: string, pdf?: {path, page}}` | 交付 SVG 或标注图的产物引用。`image` 和 `pdf` 互斥，同时提供返回 `argument_conflict`；路径限用户授权资料 |
| `demo` | `{title: string, brief: string}` | 交付经检查的交互演示。演示在 sandbox iframe 内运行。失败与部分产物须明确，结论正确性须另有依据 |

四种工具共用 [§4.4](#44-后台-job-的运行与交付) 的 `{jobId}` 回执及交付行为。各类 outcome 的任务专属 payload 见[数据模型 §4.6](data-model.md#46-后台-job)。`read_job_outcome(jobId)` 仅可读取当前 Agent 所属会话或来源授权的 Job。

### 6.6 工具 schema 约定

- 工具输入用 TypeBox 定义：未标 `?` 的字段必填，枚举取定义值；对象与数组的嵌套层同样声明 `additionalProperties: false`。工具说明中的样例必须与 schema 的字段集合一致；未知字段一律失败，不静默丢弃。
- 执行顺序为 schema 校验、角色 allowlist、业务门控（会话状态、引用归属、计划与 step 归属）。任一失败都不产生领域副作用。schema 表达不了的约束（互斥参数、条件必填、跨记录引用）由业务门控校验，失败按 `argument_conflict`、`target_invalid`、`check_not_in_step` 等码返回。
- schema 校验失败写成该 `tool_call` 的失败 `tool_result`（`invalid_request`），由模型在下一轮自行修正，不结算 turn；业务门控失败按 [§2.2](#22-错误码)的对应 `code` 返回。
- 工具定义不携带独立 `schemaVersion`。`tool_call` 持久化 `toolName` 与校验前原始参数；读取旧记录时按当前 schema 宽松解析并原样保留未知字段，跨版本变化只影响新调用。
- ID 字段取非空字符串。存在性与归属属于业务校验，不校验 UUID 文本格式。

## 7. 统一结果与副作用

### 7.1 调用与结果关联

- 工具调用及结果分别持久化，由 `toolCallId` 关联。学习者卡片作答在新 turn 接纳，答案写为该 turn 的 `tool_result`，不另写 user message，结果引用原交互的 `toolCallId`。
- 工具结果引用已完成的领域副作用时，以 `effectEntryId` 指向权威 entry。成功交接写入 `handoff`，变更计划写入 `plan_update`，已交付 Job 以 `job_delivery` 为准。失败调用没有成功领域事件。
- 前台取消回执读取 `turn_settled` 的 `outcome`。持久记录和校验前参数的保存约束见[数据模型 §4.3](data-model.md#43-transcript-entry)。

### 7.2 幂等性与副作用

| 操作 | 调用方可依赖的边界 |
| --- | --- |
| `list_*`、文件读取 | 可重复执行，每次重新校验权限 |
| `ask_user_question`、`probe`、`recall`、`quiz`、`explain`、`problem` | 同一 `toolCallId` 重放复用原 `tool_call` 与原结果（成功时为原卡片），不追加第二条 `tool_call` 或第二张卡；新的 `toolCallId` 才新建卡片。会话已有待答交互时，新的 `toolCallId` 卡片调用返回 `interaction_pending`。`problem` 的活动题门控优先于本行：已有活动题时返回 `problem_active`。 |
| `step_start` | 同一 `toolCallId` 重试复用原 `stepId`。新的调用先按 [§6.2](#62-计划教学检查与-practice) 判定：旧计划遗留的未结算 `step_started` 或多条未结算返回 `internal_error`，当前计划已有开放 step 返回 `step_already_open`，均不写新记录。step 结算后可开启下一步 |
| `step_complete` | 必须引用该 step 下已回答且为最近一次的 Check；错误映射见 [§6.2](#62-计划教学检查与-practice)。成功后 step 结算为 `passed`，重复调用复用原结果 |
| `conclude` | 同一 `toolCallId` 重试复用原结果；新的 `toolCallId` 在没有活动题时返回 `problem_not_open`，活动题卡片待答时返回 `interaction_pending`，均不结算题目 |
| `probe_done` | 同一会话一次性成功。成功后再调用返回 `probe_already_done` |
| `plan_init` | 同一调用重试复用原结果。新调用若与当前规范化 DAG 等价，则为 no-op，无新 `plan_update`。改回更早的同形 DAG 时建新快照，历史交互仍属于原快照 |
| 后台工具、自动抽取、交付 | 首次派发、显式重试、恢复和交付分别按 [§4.4](#44-后台-job-的运行与交付) 去重 |

## 8. 外部与权限边界

| 边界 | 接口要求 |
| --- | --- |
| 桌面与本地服务 | 默认 localhost。桌面 API 使用受信任窗口能力，服务限制 Host/origin 与跨站写。本地浏览器模式面向本机，公网部署须另有认证与隔离 |
| 模型 Provider | 按已配置的模型槽与角色覆盖路由，发送任务所需上下文。所选 Provider 可能接收输入、历史、工具结果和资料摘录。缺少配置时提示用户配置，失败按实际依赖报告，Provider 切换由用户决定 |
| 凭据 | 服务端模型适配器按连接取用密钥，应用 API 仅提供约定的认证与保存状态。应用管理的凭据不主动写入 Settings JSON、transcript、prompt、日志、错误和诊断。用户内容和模型输出可能包含敏感信息 |
| 搜索 Provider | 由用户另行配置，研究来源保留可打开的 URL。无可用搜索时明确报告。URL 抓取仅允许公共 HTTP(S) 地址，最多三次重定向，DNS 解析和每次重定向后均校验 IP 并固定连接目标，且执行资源上限 |
| 本地文件 | 每次按用户授权范围校验，包含路径穿越与符号链接情形。读取、解析预算和类型限制按 [§6.4](#64-本地文件工具) 与 [§9](#9-待决设计项) 执行 |
| 生成产物 | Demo 在无 Node 权限、无 same-origin、默认禁网的 sandbox iframe 中运行并使用限制性 CSP。SVG 清理脚本、事件处理器及外部资源引用 |
| 插件 | 仅发现明确安装且启用的插件。社区代码运行在受信任边界，插件输出作为不可信内容验证 |

## 9. 待决设计项

| 待决项 | 设计依据 |
| --- | --- |
| HTTP JSON 操作（会话列表、设置更新、图谱维护、删除预览、导出恢复与清空）的路由与回执 | 对应操作、权限和传输契约冻结 |
| SSE 订阅的连接内队列容量、慢连接上限与 token 批处理窗口 | 代表性并发与传输负载测量 |
| Provider 登录 pending 的详细操作回执、认证失败映射和删除冲突的 slot 列表字段 | Provider 连接契约冻结 |
| Provider 专用请求参数、原始 usage 字段映射和账单币种映射 | 各 Provider 适配契约冻结 |
| 工具 allowlist 的完整矩阵、按角色开关的 UI 和模型能力声明 | Agent 角色与能力矩阵冻结 |
| 命题查询分页、图谱详情字段和 ReasoningChain/Source 的 UI 投影 | 图谱读取契约冻结 |
| Job 列表分页、会话流以外的订阅及操作回执 | 后台任务查询和订阅契约冻结。状态机、outcome 形状与恢复语义已在 §4.4 与 §4.5 冻结 |
| 授权目录选择 UI、文件工具精确 schema、资源上限和解析错误细目 | 文件授权与解析契约冻结 |
| 图谱纠错、拆分、合并及删除预览、依赖确认和并发失败回执 | 图谱维护交互契约冻结 |
| 导出、恢复、清空的确认界面、进度和失败呈现 | 数据管理交互契约冻结 |
| 插件安装、权限授予、调用和版本兼容交互 | 插件能力与信任模型冻结 |

## 10. 契约验收基线

### 契约 ID 与来源锚点

规范性来源文档及其 ID 前缀固定如下。前缀标识组的主来源文档。

| 前缀 | 规范性来源文档 |
| --- | --- |
| `IC` | `docs/design/interface-contracts.md` |
| `PRD` | `docs/design/prd.md` |
| `ARCH` | `docs/design/architecture.md` |
| `DM` | `docs/design/data-model.md` |
| `VAL` | `docs/design/validation-plan.md` |

契约组 ID 由来源文档前缀和主来源章节路径组成，格式为 `<前缀>-<章节号>`。章节路径对应主来源文档标题显示的编号。一级章节号固定为两位；后续子章节号按标题中的十进制编号书写，不补前导零，层级之间用点号分隔。例如，接口契约第 8 节的组 ID 为 `IC-08`，数据模型第 4.2 节的组 ID 为 `DM-04.2`。

原子 ID 由组 ID 加组内序号组成，格式为 `<组 ID>.<序号>`。序号从 `01` 开始，在所属组内递增，至少两位，不添加多余前导零；例如 `IC-08.01` 和 `DM-04.2.01` 分别是组 `IC-08` 与 `DM-04.2` 的第一个原子 ID。组 ID 用于组织同一主来源章节下的契约；每个原子 ID 对应一项可独立验证的验收要求，测试标题以原子 ID 开头。已分配的组 ID 与原子 ID 永不复用或因文档重排而改号。

每个原子契约至少记录一个仓库根目录相对来源，格式为 `docs/design/<文件名>.md#<标题锚点>`，例如 `docs/design/interface-contracts.md#10-契约验收基线` 或 `docs/design/data-model.md#42-学习会话`。锚点使用对应标题生成的 GitHub 风格 Markdown 锚点，指向包含该规范性要求的最具体章节；只记录文件名、章节号或行号不能代替标题锚点。原子契约涉及多个规范性来源时，逐一记录相关锚点。来源章节移动或标题改变时保留原 ID，并更新来源锚点。清单只登记规范性正文中已采纳且可验收的要求；示例、设计理由和待决项不自动成为契约。

- 覆盖 `POST /api/sessions` 的同键复用、同键换 `kind` 冲突与首个目标消息生成标题；核对作答、显式跳过、重复提交与跨重启待答的回执。校验 §2.2 的 `code` 集合与已定义 `details` 的码，客户端只按 `code`、`category` 与 `retryable` 分支；HTTP 状态以 §2.2 的 HTTP 列为准，`interrupted` 不作为 HTTP 响应。核对 §4.5 投影隐藏未作答的正确答案、解释、参考答案、判分要点与 Practice 解法，以及 `entries`、`sideThreads`、`parentAnchor`、`imports`、`pendingInteraction` 的字段与互斥。
- 用协议测试覆盖角色 allowlist、阶段门控、工具 schema 必填性与未知字段拒绝、统一错误 envelope、Probe 枚举与 `isLearnerAnswer`、计划 DAG 和历史归属、step ID 与交互归属、服务端判分及答案投影。用 Mermaid 子集 fixtures 覆盖重复 ID、边、环、非法语法、排序和 label 比较。覆盖同一节点多个 step、失败复测复用 ID、通过后结算、重规划后旧 ID 保留，以及 Practice 解法隐藏和 prompt-level continue。覆盖 `problem_active`、`problem_not_open`、`step_already_open`、`interaction_pending`、`check_not_latest`、`step_not_found` 的拒绝路径，以及 `retest_target_invalid` 的引用未创建卡片的 `problem`、target 不一致、`retest=false` 互斥、`conclude` 同 ID 重试复用原结果，以及活动题卡片待答时 `conclude` 返回 `interaction_pending`。
- 模拟前台写入失败、回执丢失、同键并发、同键换内容、新键遇活动轮次和进程重启。核对原回执、输入只落盘一次、首次接纳才启动模型。覆盖对象字段顺序判等和正文／引用／附件顺序变更。模拟卡片展示后 turn 结算为 `waiting`、重启恢复待答卡片、答案以新 turn 续接原 tool call、普通文字跳过卡片及重复答案幂等。作答事务只写一条带 `turnId` 的 `tool_result`、不另写 user message；跳过的 `tool_result` 省略 `turnId`。读取旧 transcript 时核对旧输入可读。检查停止、重复停止、跨会话停止及与完成竞态的首个落盘终态。
- 覆盖会话隔离与快照交接，包括取快照前已完成和发送快照时完成的 Job。对照先快照后更新、连接内连续编号、跳号、慢连接、主动离开及重连前后任务继续。校验 `snapshot` 中 `currentPlan`、待答交互和 imports、七类事件的投影、UTF-16 offset、按调用 ID 清理进度以及答案字段隐藏。`explain` 的 `acceptanceCriteria` 只在已作答后出现，跳过不给 reveal。
- 让已有可交付成果的 Job 先处于待交付状态，再写入匹配的 `job_delivery`。核对 `snapshot.jobs` 和 `job_updated.job` 都将 `delivery` 编码为字符串，状态分别为 `pending`、`delivered`。成果不可交付或原会话已删除时，Job 投影省略该字段。
- 模拟后台派发失败、队列重启恢复、首次派发及导入通知去重、导入键冲突、重新导入、取消和结算竞态、并发重试及输入证据变化。用 10 页 PDF 验证可核实前 7 页时只补 8–10 页，版本或范围证据无法核实时重做请求范围。核对 Import progress 与 SourceCoverage 一致。
- 覆盖完整、独立可用部分、中间产物、无可用内容四类 Job 结果。模拟 Renderer 重载、服务正常退出、服务异常退出和整应用重启，核对 queued Job 重新调度、running/canceling Job 结算为 `error/interrupted`，旧 worker 不能提交结果。验证交付写入失败、回执丢失、原会话删除、outcome API 和 artifact 下载权限。
- 用临时 SQLite 库验证唯一约束、外键、Session 与 Source 删除级联、同一请求重复 usage 覆写、失败事务回滚、`user_version` 迁移失败恢复、WAL 快照导出、无引用 artifact 清理和全库恢复的原子性。
- 验证 Provider 连接显示名、API key connection scope、订阅/CLI Provider scope、`signOut` 与删除冲突。检查授权目录、路径穿越、符号链接、私网和 metadata URL、逐跳重定向、DNS 变化、响应大小、超大／损坏／无 OCR 文件，以及 Demo iframe 和 SVG 清理。
- 创建侧线程时验证父会话类型、锚点归属、`anchorStepId` 存在于父会话且其 `step_started.seq` 不大于锚点 entry 的 `seq`、创建请求幂等和锚点上下文边界。让主会话与侧线程同时运行并分别挂起待答卡片，重启后验证两者各自恢复；校验返回摘要来源属于侧线程、不会改写主线交互或注入已运行 turn。删除侧线程时验证关联返回 entry 清理，删除父会话时验证子线程、Job、usage 与产物级联清理。
- 对 Source 文件、粘贴文本和 Teach 会话 anchor 分别模拟 available、missing、unreadable、changed 投影，确认可用状态变化不删除 provenance。验证 Import 重试后按 unitKey 汇总进度且不重复计数。
- 同一授权路径和哈希从两个会话导入时验证 Source 复用；删除一个会话仍保留另一个 Import 使用的 Source 和 provenance，删除最后一个 Import 或显式删除 Source 后才清理其图谱引用。确认用户原文件始终保留。
- 离线加载随应用发布的模型与价格目录，验证 `catalogVersion`、Provider/模型组合查找、连接级覆盖优先于 Provider 级覆盖、未知模型能力校验、有效日期费率和 `unpriced`。更新目录后既有 UsageRecord 的成本保持原值。
- 在各发布目标平台的 Electron 打包应用中启动 SQLite，验证驱动可加载、WAL 与外键生效、迁移和事务可用、退出后重新打开数据一致。

教学质量、学习迁移与人工判分的方法见[评测与测试](validation-plan.md#评测与测试)。
