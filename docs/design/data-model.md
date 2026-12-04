# Tutorail 数据模型

> 状态：设计草案（2026-12-04）｜本文是持久实体、字段、引用、版本与恢复依据的权威。
>
> [设计导航](README.md) · [产品需求](prd.md) · [接口契约](interface-contracts.md) · [架构设计](architecture.md) · [评测与验收计划](validation-plan.md)

## 1. 范围与原则

本文覆盖设置、教学与练习会话、transcript、计划快照、后台 Job、Import、usage 和个人知识图谱。设置是版本化 JSON 文件，学习数据与关系存入单个 SQLite 数据库，二进制产物存于本地产物目录，凭据保留在专用凭据存储。字段示意表达逻辑关系。

- 情景记录与语义知识分开持久化。Practice 的题目、回答和 verdict 属于会话，图谱记录有 provenance 的命题与推理关系。
- 会话阶段、活动交互、教学进度和 Job 交付状态由权威记录推导。SSE 恢复读取这些记录，连接内的传输事件不落盘。
- SQLite 外键保持启用，结构迁移使用事务并以 `PRAGMA user_version` 标识版本。业务写入由本机服务的单一写入协调器执行。
- 凭据归专用存储。学习记录由用户主动清理，应用不设自动删除的 TTL。

## 2. 持久化分区

| 分区 | 逻辑内容 | 持久位置 |
| --- | --- | --- |
| 设置 | 模型槽、连接、角色覆盖、预算、提示词覆盖、外观、文件授权和调试选项 | `settings.json` |
| 学习数据 | Session、TranscriptEntry、PlanSnapshot、PlanNode、PlanEdge、UsageRecord | `tutorail.sqlite` |
| 后台任务 | Job、JobOutcome、Import、SourceCoverage、Artifact 元数据 | `tutorail.sqlite` |
| 知识图谱 | Source、Proposition、ReasoningChain、Provenance、IdentityReview、Alias | `tutorail.sqlite` |
| 持久粘贴文本 | 粘贴文本原文和哈希 | `pasted_text_contents` 表 |
| 二进制产物 | PDF 页图、视觉产物、演示和其他文件内容 | `artifacts/`，由 SQLite 中的 artifact ID 索引 |
| 凭据 | Provider 连接对应的 API key 和认证状态 | 专用凭据存储 |
| 插件注册 | 插件 ID、版本、启用状态与授予能力 | `tutorail.sqlite` 的 `PluginRegistry` 表 |

`tutorail.sqlite`、`settings.json` 和 `artifacts/` 位于用户本地数据目录。SQLite 使用 WAL，每个连接启用外键。关系记录、状态迁移和删除级联在事务内提交。大型文件不存入数据库，文件写入与数据库提交顺序见[完整性约束](#6-完整性约束)。

## 3. 关系概览

```mermaid
erDiagram
    LEARNING_SESSION ||--o{ TRANSCRIPT_ENTRY : contains
    LEARNING_SESSION ||--o| SOURCE : represented_by
    LEARNING_SESSION ||--o{ PLAN_SNAPSHOT : records
    LEARNING_SESSION |o--o{ USAGE_RECORD : records
    LEARNING_SESSION o|--o{ LEARNING_SESSION : parent
    LEARNING_SESSION ||--o{ JOB : originates
    JOB |o--o{ USAGE_RECORD : records
    LEARNING_SESSION ||--o{ IMPORT : accepts
    SOURCE ||--o{ IMPORT : imported_as
    SOURCE ||--o| PASTED_TEXT_CONTENT : stores
    IMPORT ||--|{ JOB : processed_by
    JOB |o--o| JOB : retries
    JOB ||--o| JOB_OUTCOME : produces
    JOB_OUTCOME ||--o{ ARTIFACT : exposes
    JOB |o--o| TRANSCRIPT_ENTRY : delivered_by
    SOURCE ||--o{ PROVENANCE : supports
    PROVENANCE }|--o| PROPOSITION : supports
    PROVENANCE }|--o| REASONING_CHAIN : supports
    PROPOSITION }o--o{ REASONING_CHAIN : participates_in
    SOURCE ||--o{ SOURCE_COVERAGE : tracks
    JOB ||--o{ SOURCE_COVERAGE : records
    TRANSCRIPT_ENTRY ||--o| PROBE_ASSESSMENT : contains
    PLAN_SNAPSHOT ||--|{ PLAN_NODE : contains
    PLAN_SNAPSHOT ||--o{ PLAN_EDGE : contains
    PLAN_NODE ||--o{ PLAN_EDGE : from_node
    PLAN_NODE ||--o{ PLAN_EDGE : to_node
```

图示表达逻辑引用。Provenance 嵌入知识记录，Probe assessment 嵌入 `handoff` entry。Job 交付事实是原会话的 `job_delivery` entry。会话删除时同时清理由该会话拥有的 Job、JobOutcome 与本地产物。会话创建与空会话的初始 `title` 见[接口契约的会话创建](interface-contracts.md#会话创建)。

## 4. 记录模型

### 4.1 设置

```text
Settings
  schemaVersion: integer
  providerConnections: Record<string, ProviderConnection>
  modelSlots: { strong?: ModelSlotBinding, cheap?: ModelSlotBinding, vision?: ModelSlotBinding }
  roleModelOverrides: Partial<Record<AgentRole, ModelSlotBinding>>
  roleInferenceOverrides: Partial<Record<AgentRole, { thinking?: ThinkingLevel, maxOutputTokens?: integer }>>
  contextBudget: { maxInputTokens?: integer, maxOutputTokens?: integer }
  searchConnectionId?: string
  enabledReadTools: ("list_sessions" | "list_propositions")[]
  debug: { captureProviderEvents: boolean }
  catalogOverrides: { models: ModelCatalogOverride[], prices: PriceOverride[] }
  promptOverrides: Partial<Record<AgentRole, PromptOverride>>
  appearance: object
  fileAccess: { allowedDirectories: string[] }

ProviderConnection
  providerId: string
  displayName: string
  endpoint?: string

ModelSlotBinding
  connectionId: string
  modelId: string

AgentRole
  "prober" | "teacher" | "practice" | "side_thread" | "researcher"
  | "pdf_reader" | "visual_maker" | "demo_builder" | "extractor" | "auditor"

ThinkingLevel
  "off" | "minimal" | "low" | "medium" | "high" | "max"

ModelCatalogOverride
  connectionId?: string
  providerId: string
  modelId: string
  displayName?: string
  contextWindowTokens?: integer
  capabilities?: { inputImages?: boolean, toolCalling?: boolean, streaming?: boolean }

PriceOverride
  connectionId?: string
  providerId: string
  modelId: string
  currency: string
  inputPerMillion?: string
  outputPerMillion?: string
  cacheReadPerMillion?: string
  effectiveDate: date

ModelCatalog
  catalogVersion: string
  publishedAt: date
  models: ModelCatalogEntry[]
  prices: PriceCatalogEntry[]

ModelCatalogEntry
  modelId: string
  providerId: string
  displayName: string
  contextWindowTokens: integer
  capabilities: { inputImages: boolean, toolCalling: boolean, streaming: boolean }

PriceCatalogEntry
  modelId: string
  providerId: string
  currency: string
  effectiveDate: date
  inputPerMillion?: string
  outputPerMillion?: string
  cacheReadPerMillion?: string

PromptOverride
  revisionId: string
  fragments: Record<string, string>
  updatedAt: timestamp
```

```text
PluginRegistry（SQLite 表，不存于 settings.json）
  pluginId: string
  version: string
  enabled: boolean
  grantedCapabilities: string[]
```

目录清单随应用版本发布，不依赖联网获取；目录变更时递增 `catalogVersion`。模型按 `(providerId, modelId)` 唯一定位，价格按 `(providerId, modelId, currency, effectiveDate)` 唯一定位，查询时选择不晚于当前日期的最新有效项。`ModelSlotBinding` 通过 `connectionId` 对应连接的 `providerId` 查找目录。Settings 中目录覆盖按 `(connectionId?, providerId, modelId)` 匹配；每个覆盖键至多一条记录，连接级覆盖的 `providerId` 必须与该连接一致。有效模型字段逐项合并，先用随应用发布的目录，再应用 Provider 级覆盖，最后应用连接级覆盖。未收录模型只有在合并后明确具备上下文窗口和 `inputImages`、`toolCalling`、`streaming` 能力声明时才可用于模型槽。价格按 `(providerId, modelId, currency, effectiveDate)` 查询适用费率，逐项应用 Provider 级和连接级覆盖；缺少可用价格的字段保持未定价，usage 总费用无法可靠计算时标记为 `unpriced`。目录随应用离线可用，费率更新由应用版本发布，不在运行时静默联网刷新。`settings.json` 的 `schemaVersion` 由启动迁移更新。Provider adapter 将应用级 `ThinkingLevel` 映射到 Provider 参数，不支持的级别在启动模型前拒绝。

`providerConnections` 以服务端创建的 UUIDv4 `connectionId` 为键。`providerId`、`displayName` 与可选的 `endpoint` 在同一连接内固定，改动 `providerId` 或 `endpoint` 时建立新连接。`endpoint` 仅保存非秘密地址。记录省去通用 `authMode` 字段。多个连接可属于同一 Provider，多个模型槽和角色覆盖可引用同一连接，每个 `connectionId` 引用必须有效。插件启用状态保存在独立的 `PluginRegistry` 表中。

Settings 校验确保每个目录覆盖键至多一条记录。带 `connectionId` 的覆盖必须引用现存连接，且该连接的 `providerId` 与覆盖一致。

API key 按 `connectionId` 保存于专用凭据存储，替换密钥沿用该 ID。连接删除完成后其专用凭据亦已清除，历史会话与 UsageRecord 独立保留。用户侧认证与删除操作见[接口契约 §4.1](interface-contracts.md#provider-连接与模型槽)。

### 4.2 学习会话

```text
LearningSession
  sessionId: string
  kind: "teach" | "practice" | "side_thread"
  title: string
  parentSessionId?: string
  anchorEntryId?: string
  anchorStepId?: string
  creationRequestId: string
  creationInputDigest: string
  createdAt: timestamp
  updatedAt: timestamp
```

`sessionId` 是不透明标识。Teach 的 Prober 与 Teacher 阶段共用会话。`side_thread` 使用独立 Session 和 TranscriptEntry，`parentSessionId` 指向一个 `teach` 或 `practice` 主会话，`anchorEntryId`/`anchorStepId` 固定创建时的主线位置。侧线程不能再作为其他侧线程的父会话。所有会话在创建时保存 `creationRequestId` 和 `creationInputDigest`，由 `creationRequestId` 唯一定位创建请求；相同请求重试复用原会话，键相同但内容不同返回冲突。`kind=side_thread` 时父会话和锚点字段必须存在，其他 session kind 必须省略。锚点 entry 必须属于父会话；若提供 `anchorStepId`，该步骤必须存在于父会话，且其 `step_started.seq` 不大于锚点 entry 的 `seq`。侧线程模型上下文只读使用父会话中 `seq` 不大于锚点 entry 的记录，包含锚点 entry，不读取其后的记录。侧线程的普通输入、待答交互、前台 turn、Job 和 usage 均归属独立 Session，不改变父会话的活动 turn。创建侧线程时不接纳首条学习者消息，首个目标仍通过普通 turn 提交。首个非空目标消息去除首尾空白并折叠连续空白，截取前 80 个 Unicode code point 作为持久 `title`；没有目标消息时显示「新会话」。TranscriptEntry、PlanSnapshot 和 UsageRecord 使用独立 SQLite 行，以 `sessionId` 外键归属。阶段、待答问题、当前 reasoning step 与 Practice 活动题由 entries 派生（活动题谓词见[§4.3](#43-transcript-entry)）。reasoning step 由 `step_started` 与 `step_settled` entries 标识和结算。

`creationRequestId` 等于创建请求的 `clientRequestId`。`creationInputDigest` 的规范化对象为 `{kind, parentSessionId, anchorEntryId, anchorStepId}`，缺失字段取 `null`。侧线程返回摘要的规范化对象为 `{sideThreadSessionId, sourceEntryIds, summary}`，`sourceEntryIds` 按提交顺序参与摘要。两者的编码与 `inputDigest` 相同：经 RFC 8785 规范化后计算 UTF-8 字节的 SHA-256，以 64 位小写十六进制持久化。规范化结果的成员按 UTF-16 code unit 排序、不含空白，例如：

```text
Teach         {"anchorEntryId":null,"anchorStepId":null,"kind":"teach","parentSessionId":null}
Practice      {"anchorEntryId":null,"anchorStepId":null,"kind":"practice","parentSessionId":null}
侧线程        {"anchorEntryId":"0190…","anchorStepId":null,"kind":"side_thread","parentSessionId":"0190…"}
侧线程返回    {"sideThreadSessionId":"0190…","sourceEntryIds":["0190…","0190…"],"summary":"…"}
```

#### 前台 turn 的接纳与结算

UUIDv4 `clientRequestId` 和 `inputDigest` 只在请求首次受理时写入（普通输入、作答、跳过或 `side_thread_return`），重发不重写；同请求一并持久化在 entry 顶层。`(sessionId, clientRequestId)` 唯一定位该 entry，并可读取其原 `turnId` 与 `entryId`。该键是 transcript 层的会话级幂等键，覆盖同一会话的前台输入、作答、跳过与 `side_thread_return`；命中同一键时只比较命中的那条记录的 `inputDigest`，摘要不同一律返回 `idempotency_conflict`，不因请求类型不同而另立规则。Import 使用自己的 `(sessionId, clientRequestId)` 唯一约束，会话创建使用 `creationRequestId`，两者不与 transcript 键混用。未接纳的提交没有新输入 entry，缺少提交字段的旧输入仍可读取。

`inputDigest` 对首次提交的正文、附件和卡片引用按 RFC 8785 规范化后，计算 UTF-8 字节的 SHA-256，并以 64 位小写十六进制字符串持久化。对象字段顺序不影响摘要，内容、引用值和附件数组顺序参与计算。[RFC 8785](https://www.rfc-editor.org/rfc/rfc8785.html)

已接纳的前台 turn 最多有一条 `turn_settled` entry，顶层 `turnId` 指向所属轮次，`payload.outcome` 取 `completed`、`waiting`、`aborted`、`failed` 或 `interrupted`。`waiting` 表示模型执行已结束且会话有待回答交互，不占用活动 turn。交互答案以新 turn 接纳，答案写为该 turn 的 `tool_result`，不另写 user message，并可通过原 `toolCallId` 继续模型处理。只有存在接纳事实且没有结算记录的轮次，才满足重启补记 `interrupted` 的持久条件。缺少 `turn_settled` 的旧 transcript 仍可读取，补记 `interrupted` 须另有该轮次已接纳的证据。未写完的已保存助手输出保持 `partial`。接纳、取消回执与快照时序见[接口契约 §4.2](interface-contracts.md#42-前台-turn-时序)。

### 4.3 Transcript entry

`TranscriptEntry` 每条记录对应 SQLite 一行。`payloadJson` 保存下表定义的 payload，读取投影时解析为对象。`toolCallId` 是为关联查询保存的索引列，与 payload 同值。`(sessionId, entryId)`、`(sessionId, seq)` 和非空 `(sessionId, clientRequestId)` 唯一；同一会话中 `tool_call` 的 `toolCallId` 唯一，`tool_result` 外键引用它。`seq` 按同一会话的事务提交顺序严格递增。前台 turn 产生的输入或交互 entry 必须有关联 `turnId`；作答事务只写一条携带 `turnId` 的 `tool_result`，不另写 user message。独立的 `side_thread_return` 操作可省略 `turnId`，但携带 `clientRequestId` 和 `inputDigest` 并按 session 去重。`job_delivery` 以 `jobId` 归属 Job 并省略 `turnId`。跳过卡片写入的 `tool_result` 不属于任何 turn，同样省略 `turnId`。

```text
TranscriptEntry
  sessionId: string
  entryId: string
  seq: integer
  turnId?: string
  clientRequestId?: string
  inputDigest?: string
  toolCallId?: string
  createdAt: timestamp
  type: EntryType
  payloadJson: string
```

| `type` | `payload` 的核心字段与约束 |
| --- | --- |
| `message` | 使用下方 MessagePayload |
| `tool_call` | `toolCallId`、`toolName`、校验前原始参数的结构、可选服务端关联引用。排除 secret。Teacher 的 quiz/explain 关联接纳时有效的 `{planId, nodeId, stepId}` |
| `tool_result` | `toolCallId`、结果状态、可选 `effectEntryId`、可选 `interactionStatus: "answered" \| "skipped"`、学习者回答、判分结果或 `ErrorInfo`。交互回答可在新 turn 中引用先前 turn 的调用 |
| `handoff` | `causedByToolCallId`、Probe assessment。是成功 `probe_done` 的权威记录，同一 Teach 会话至多一条 |
| `plan_update` | `causedByToolCallId`、已保存的 `planId`。仅在成功改变计划时出现 |
| `job_delivery` | `jobId`、`outcomeId`。是 Job 已交付的权威记录，每个 Job 至多一条 |
| `side_thread_return` | `sideThreadSessionId`、`parentAnchorEntryId`、`sourceEntryIds`、`summary`。是学习者主动带回主线的侧线程摘要；来源 entry 必须属于该侧线程。该操作不自动启动模型 turn |
| `step_started` | `causedByToolCallId`、`stepId`、`planId`、`nodeId`。是一次 reasoning step 的权威起点 |
| `step_settled` | `causedByToolCallId`、`stepId`、`outcome`、可选 `evidenceToolCallId`。`outcome` 取 `passed` 或 `superseded` |
| `turn_settled` | `outcome`、执行失败时的 `error: ErrorInfo`，顶层 `turnId` 必填 |

```text
MessagePayload
  role: "user" | "assistant"
  agentRole?: "prober" | "teacher" | "practice" | "side_thread"
  stepId?: string
  content: ContentPart[]
  completion?: "complete" | "partial"

ContentPart
  | { type: "text", text: string }
  | { type: "image", artifactId: string, mediaType: string, name?: string }
  | { type: "file", artifactId: string, mediaType: string, name: string }

ProbeAssessment
  strands: [{ strand: string, assessment: "demonstrated" | "misconception" | "untested", evidenceQuality?: "reasoned" | "guess", evidenceEntryIds: string[] }]
  summary?: string

ErrorInfo
  code: string
  category: "validation" | "conflict" | "not_found" | "permission" | "dependency" | "internal"
  retryable: boolean
  userMessage: string
  details?: object
```

助手消息必须记录 `agentRole`，已生成内容标记 `complete` 或 `partial`。Teacher 属于某个 reasoning step 的消息记录 `stepId`。用户消息省略 `agentRole`、`stepId` 与 `completion`。图片与文件内容块只保存 artifact 引用，不内联字节。

`step_start` 由服务端创建 `stepId` 并追加 `step_started`。`stepId` 在会话内唯一，绑定创建时有效的 `planId` 与 `nodeId`。同一节点可有多个 step。检查未通过时 step 保持开放，修复和复测复用原 `stepId`。Teacher 以 `step_complete` 提交通过判定，服务端校验所引用的是该 step 最近一次已回答的 Check，再追加带 `evidenceToolCallId` 的 `step_settled`。重规划使未结 step 以 `superseded` 结算。当前 step 是当前 `planId` 下唯一一条没有 `step_settled` 的 `step_started`。若同一会话中存在其他未结算的 `step_started`（当前计划下多条，或旧计划遗留），视为数据不一致，读取投影时按 `internal_error` 处理，不猜测当前 step。服务端只接受当前开放 step 上的 Teacher 交互。

待答交互由创建卡片的 `tool_call` 与尚不存在的关联 `tool_result` 派生；同一 `toolCallId` 至多一条 `tool_result`。作答与显式跳过都写为该 `toolCallId` 的 `tool_result`：作答承载答案输入的 `clientRequestId` 与 `inputDigest`，跳过承载自己的 `clientRequestId` 与 `inputDigest`，用于重试查重。同一会话至多一个待答交互；已有待答交互时创建新卡片按接口契约返回 `interaction_pending`。

Practice 活动题是当前会话中尚未结题的 `problem` `tool_call`。`problem` 调用在以下任一情况下已结题：其 `tool_result` 的 `interactionStatus=skipped`，其 `tool_result.status=error`，或在该调用之后、下一条 `problem` `tool_call` 之前（按 `seq`）出现 `status=ok` 的 `conclude` `tool_result`。未结题的 `problem` 多于一条时视为数据不一致，按 `internal_error` 处理；没有未结题的 `problem` 时无活动题，恰有一条时该条即当前活动题。

Probe assessment 的每个 strand 必须有 `evidenceEntryIds` 数组。`assessment` 取 `demonstrated`、`misconception` 或 `untested`。`evidenceQuality` 描述回答依据，取 `reasoned` 或 `guess`，不替代 assessment。`isLearnerAnswer(entry)` 为真，当且仅当 entry 是 `role=user` 的 message，或为 `interactionStatus=answered`、含非空回答并引用同会话有效 `toolCallId` 的 `tool_result`。`skipped`、错误结果和助手消息不满足该谓词。非空证据引用必须满足该谓词并属于当前会话，空数组表示未测。rubric 的验证方法见[评测与测试](validation-plan.md#评测与测试)。

选择题的回答记录保存 `selectedOptionId`，必须引用原题选项。Probe 选择题还可保存自报的 `reasoning` 和 `confidence`，自由回忆保存 `text` 和可选的自报 `confidence`。Confidence 取 `low`、`medium` 或 `high`，缺失则省略。Practice 的 `modelSolution` 属于情景记录，其投影权限见[接口契约 §6.2](interface-contracts.md#62-计划教学检查与-practice)。Practice 题目身份取其 `problem` 调用的 `toolCallId`，不另建题目实体；`conclude` 作用于当前活动题，没有活动题时按接口契约返回 `problem_not_open`；`conclude` 的 `retest` 与可选的 `retestOfProblemToolCallId` 随该调用的原始参数持久化，后者指向被复测且已创建卡片的原题调用，`retest=false` 时不得提供。`retest` 由 Practice Agent 从会话上下文读取，首版不另设待复测查询。

### 4.4 计划快照

PlanSnapshot 只保存规范化 DAG。原始 Mermaid 已在创建该计划的 `tool_call` 中留档。

```text
PlanSnapshot
  planId: string
  sessionId: string
  createdAt: timestamp
  nodes: [{ nodeId: string, label: string }]
  edges: [{ from: string, to: string }]
```

每次成功改变当前计划，保存完整的无环依赖快照和新的 `planId`。按 transcript 的 `seq` 取最近一条 `plan_update`，据此定位当前计划。节点 ID 在所属快照内唯一，边的两端须引用同一快照的有效节点。持久化时节点按 ID 排序，边按 `(from, to)` 排序；同图比较包含节点标签和边集合。

Teacher 的每道 quiz/explain 持久关联接纳时有效的 `{planId, nodeId, stepId}`，其中 `nodeId` 须存在于该快照，`stepId` 须对应同一节点和计划下的开放 step。重规划后，即使节点同名，所要检查的推理也可能改变，必要时按新快照重新检查。旧题与结果留在旧快照，新计划进度由关联新快照的交互推导。计划无需独立的学习者接受标记。相同 DAG 的 no-op、重复调用及改回更早快照的行为见[接口契约 §7.2](interface-contracts.md#72-幂等性与副作用)。

### 4.5 Usage

```text
UsageRecord
  requestId: string
  sessionId?: string
  jobId?: string
  turnId?: string
  toolCallId?: string
  providerId: string
  modelId: string
  recordedAt: timestamp
  inputTokens?: integer
  outputTokens?: integer
  cachedTokens?: integer
  costStatus: "priced" | "unpriced"
  currency?: string
  estimatedCost?: string
```

每条 UsageRecord 恰有一个 owner，SQLite `CHECK` 约束要求 `sessionId` 与 `jobId` 恰有一个非空值；对应外键删除时级联清理。`requestId` 标识一次实际 Provider 请求且唯一。流式阶段与最终响应重复报告的 usage 按同一 `requestId` 覆写，不重复累加；重试请求使用新 ID。`currency` 使用 ISO 4217 代码，`estimatedCost` 使用十进制字符串避免浮点舍入。`estimatedCost` 在记录创建时按当时有效的目录或用户费率计算并持久化，后续目录更新不重算历史值。仅持久化 Provider 实际返回或本地可可靠计算的 usage。缺失字段省略，价格未知取 `unpriced`。Provider 原始 usage 映射见[接口契约 §9](interface-contracts.md#9-实现前待决项)。

### 4.6 后台 Job

```text
Job
  jobId: string
  retryOfJobId?: string
  origin:
    | { type: "tool_call", sessionId: string, toolCallId: string }
    | { type: "session_turn", sessionId: string, turnId: string }
    | { type: "source_import", sessionId: string, importId: string, sourceId: string }
  kind: string
  status: "queued" | "running" | "canceling" | "done" | "error" | "aborted"
  reason?: ErrorInfo
  createdAt: timestamp
  updatedAt: timestamp

JobOutcome
  outcomeId: string
  jobId: string
  kind: string
  completeness: "complete" | "partial"
  summary: string
  completedScope?: object
  gaps?: [{ scope: object, reason: string }]
  artifacts: [{ artifactId: string, name: string, mediaType: string, sizeBytes?: integer }]
  payload: object
  producedAt: timestamp

Import
  importId: string
  sessionId: string
  clientRequestId: string
  inputDigest: string
  sourceId: string
  locator: { type: "file", path: string, contentHash: string }
    | { type: "pasted_text", contentId: string, contentHash: string }
  displayName: string
  acceptedAt: timestamp
  status: "queued" | "running" | "canceling" | "partial" | "done" | "error" | "aborted"
  firstJobId: string
  lastJobId: string
  expectedUnits?: integer
  lastError?: ErrorInfo

Artifact
  artifactId: string
  outcomeId: string
  relativePath: string
  mediaType: string
  sizeBytes: integer
  contentHash: string
```

单个 `jobId` 标识一次运行。首次运行省略 `retryOfJobId`，三类来源分别以 `toolCallId`、`(sessionId, turnId)`、`(sessionId, importId)` 唯一关联首次运行。`importId` 标识一次已接纳导入，重复的同次导入通知复用它，主动再次导入取得新标识。`Import.locator` 与 `inputDigest` 是接纳时输入版本的不可变快照；Source 的 locator 可在用户重新定位后更新。`sourceId` 标识资料来源，其身份规则见 [§7](#7-待决项)。

重试保留 `kind` 与 `origin`，以 `retryOfJobId` 引用直接前驱。每个前驱最多有一个直接后继。JobOutcome 保留在实际产出的运行下，SourceCoverage 引用实际处理该单元的运行。`Import.lastJobId` 指向最新尝试，初始时等于 `firstJobId`。Import 状态跟随最新尝试：`queued`、`running`、`canceling`、`error` 和 `aborted` 与 Job 一致；Job 为 `done` 时，若 outcome 为 `partial`，或任何已知 unit 的 coverage 不是 `complete`，或 `expectedUnits` 大于已完成的唯一 unit 数，则为 `partial`，否则为 `done`。`lastError` 仅在最新尝试以错误或取消终结时保留相应原因。Import 进度按 `unitKey` 去重，每个单元取重试链上最新 Job 的 coverage，`expectedUnits` 未知时省略百分比。续做必须有能核实输入版本与实际已完成范围的持久记录；重试行为见[接口契约 §4.4](interface-contracts.md#44-后台-job-的运行与交付)。

Job 状态迁移为 `queued -> running -> done | error`，取消请求将 `queued` 或 `running` 变为 `canceling`，随后到达 `aborted`，若完成先提交则保留 `done`。服务重启后 queued 任务重新调度，running/canceling 任务以 `error` 和 `ErrorInfo.code=interrupted` 结算。`error` 与 `aborted` 必须有 `ErrorInfo`。只有可用内容才有独立 JobOutcome，`completeness` 必填并相对请求范围记录。可独立交付的部分成果须关联已完成范围、缺口和原因。`JobOutcome.kind` 必须等于对应 Job 的 `kind`。Outcome 按 `jobId` 查询，读取权限继承其 origin 的 session 或 Source。删除 `origin.sessionId` 对应会话，或删除 `origin.type=source_import` 且其 `sourceId` 对应的来源时，在事务内删除关联 Job、Outcome 和产物元数据，事务提交后清理文件。

Job 的执行状态、outcome 和交付事实分别保存。已交付的唯一依据是原会话中含匹配 `jobId` 与 `outcomeId` 的 `job_delivery`。

`JobDeliveryView` 是仅在运行时派生的内部视图。任务已结算、原会话存在且 outcome 可交付时，视图包含该运行的 `jobId` 和 `status`。尚无匹配的 `job_delivery` 时取 `pending`，已有匹配记录时取 `delivered`，可选的 `deliveryEntryId` 仅供内部引用该条 entry。SSE 仅将视图的状态投影为字符串 `delivery`。接口投影、outcome 查询和补交付时序见[接口契约 §4.3](interface-contracts.md#43-会话-sse-订阅)与[§4.4](interface-contracts.md#44-后台-job-的运行与交付)。

### 4.7 知识图谱记录

图谱实体和引用分别存于 SQLite 表。Teach 会话可有一个 `session` Source；Practice 会话不创建 Source。持久导入创建 `user_material` 或 `pasted_text` Source，并由 Import 记录接纳上下文。文件身份及重复导入规则见[接口契约 §4.4](interface-contracts.md#44-后台-job-的运行与交付)。

```text
Source
  sourceId: string
  kind: "session" | "user_material" | "pasted_text"
  sessionId?: string
  locator?: { type: "file", path: string, contentHash: string }
    | { type: "pasted_text", contentId: string, contentHash: string }
  displayName?: string

SourceAvailability
  "available" | "missing" | "unreadable" | "changed"

PastedTextContent
  contentId: string
  sourceId: string
  text: string
  contentHash: string

Proposition
  propositionId: string
  statement: string
  verificationStatus: "unverified" | "verified" | "disputed"
  provenance: Provenance[]

ReasoningChain
  chainId: string
  premiseIds: string[]
  conclusionId: string
  reasoning: string
  verificationStatus: "unverified" | "verified" | "disputed"
  provenance: Provenance[]

Provenance
  sourceId: string
  anchor:
    | { type: "transcript_entry", entryId: string }
    | { type: "document_span", location: DocumentLocation }

DocumentLocation
  | { type: "text_range", start: integer, end: integer, offsetUnit: "unicode_code_point" }
  | { type: "pdf_page", pageNumber: integer, start?: integer, end?: integer, offsetUnit: "unicode_code_point" }

SourceCoverage
  coverageId: string
  sourceId: string
  jobId: string
  unitKey: string
  unit: object
  status: "complete" | "partial" | "error" | "skipped"

IdentityReview
  reviewId: string
  entityType: "proposition" | "reasoning_chain"
  candidateIds: string[]
  decision: "approved_merge" | "keep_separate" | "pending"
  approvedBy?: "learner" | "operator"
  confidence?: number
  modelId: string
  createdAt: timestamp
  decidedAt?: timestamp

EntityAlias
  entityType: "proposition" | "reasoning_chain"
  aliasId: string
  canonicalId: string
  createdAt: timestamp
```

- Proposition 和 ReasoningChain 至少有一个可解析的 provenance，允许多来源共同支持同一实体。`verificationStatus` 表示证据核验程度，不由 provenance 自动推出。`verified` 仅由人工核验设置，来源冲突时取 `disputed`。ReasoningChain 的每个 premise 与 conclusion 必须引用现存 Proposition。
- `kind=session` 的 Source 必须有 `sessionId` 且没有文件 locator，只用于 Teach 会话。`user_material` 和 `pasted_text` 必须有 Import locator。Session Source 锚定该 Teach 会话中 `agentRole=teacher` 的具体讲解 entry。文本范围使用 0 起始、右开区间的 Unicode code point 偏移；PDF 页码从 1 开始，页内范围使用相同偏移单位。无 OCR 的扫描页只记录页级范围和未读状态。来源记录存在且 anchor 在本地记录可解析即为有效来源，原文件缺失或不可读不移除 provenance，也不删除图谱知识。

`SourceAvailability` 是读取投影时派生的状态，不写入 Source 表。文件 locator 的哈希匹配且可读时为 `available`，路径不存在时为 `missing`，路径存在但无法读取时为 `unreadable`，可读但内容哈希已变化时为 `changed`。粘贴文本内容对象不存在时为 `missing`，读取失败时为 `unreadable`，哈希不匹配时为 `changed`。会话来源按 transcript anchor 解析，anchor 可解析时为 `available`。文件 anchor 在接纳时按 Source 保存的 `contentHash` 校验并绑定该版本；后续是否能打开原文件只影响可用状态，不影响已记录 anchor 的有效性。
- Import 由当前 session 接纳，`(sessionId, clientRequestId)` 唯一。`inputDigest` 相同的重复提交复用 Import 和首个 Job，键相同但内容不同返回冲突。显式重新导入使用新键并生成新 `importId`。SourceCoverage 记录稳定的 `unitKey`、实际处理单元、状态和 `jobId`；`(jobId, sourceId, unitKey)` 唯一。`unitKey` 在同一 Source 内容版本和处理任务内稳定标识页、文本块等单元，使重试可按同一单元合并覆盖状态。重试追加新的 coverage 行，不改写历史运行的覆盖证据。
- Auditor 用规范化 statement 哈希召回精确候选，并用 trigram 相似度召回相近候选。审核建议写入 IdentityReview，合并须由学习者或 operator 批准。`decision=approved_merge` 时 `approvedBy` 必填。确定性 merger 只处理已批准记录，更新引用并写 EntityAlias。读取 alias 时解析到 canonical ID。

## 5. 删除与来源贡献

删除主会话时，在同一 SQLite 事务中删除其侧线程、transcript、计划、usage、Import、关联 Job/outcome/coverage/artifact 元数据，以及主会话中的 `side_thread_return` entries。单独删除侧线程时，同样删除其被带回主会话的 `side_thread_return` entries；删除侧线程不会删除主会话。Teach 专属的 `session` Source 随会话删除。导入 Source 若仍被其他 Import 引用则保留，删除该 Source 的最后一个 Import 时才删除 Source 及其应用内内容对象。显式删除 Source 时删除所有关联 Import、Job、outcome、coverage、provenance 和产物元数据。Proposition 或 ReasoningChain 失去全部有效 provenance 时删除该实体。Proposition 被删除时，同时删除所有将它作为 premise 或 conclusion 的 ReasoningChain，再清理这些链的 provenance。删除 Source 记录和应用内文本副本，不删除用户原文件。事务提交后清理关联 artifact 文件。

删除预览与确认见[接口契约 §9](interface-contracts.md#9-实现前待决项)。图谱记录删除、provenance 级联和关联 Job 删除在同一 SQLite 事务内提交。

## 6. 完整性约束

- SQLite 外键在每个连接启用。`(sessionId, entryId)`、`(sessionId, seq)`、非空 `(sessionId, clientRequestId)`（作用域见 §4.2）、tool_call 的 `(sessionId, toolCallId)`、`type=tool_result` 行的 `(sessionId, toolCallId)`（部分唯一索引）、`requestId`、`(sessionId, Import.clientRequestId)`、`creationRequestId`、`(jobId, sourceId, unitKey)` 和 JobOutcome 的 `jobId` 受唯一约束。Session 的 `parentSessionId`、`anchorEntryId` 使用复合外键指向父 Session 与其 entry；删除父 Session 时级联删除 side_thread。PlanEdge 的 `(planId, from)` 与 `(planId, to)` 都引用同一快照中的 PlanNode。
- 应用生成的实体 ID 使用 UUIDv7，客户端提交键 `clientRequestId` 使用 UUIDv4。时间戳统一使用 UTC RFC 3339 毫秒精度，`seq` 是每个 session 内从 1 开始严格递增的 64 位整数。
- Session、Job、Import、Source、Outcome、Usage 和 transcript 的关联写入在一个 SQLite 事务中提交。失败回滚不留下半条 turn、重复 Job 或悬空引用。
- 字符串 payload 存为 JSON 文本。迁移时保留未知 payload 字段，应用不认识的旧字段仍能原样读取和导出。
- artifact 先写入同一数据目录下的临时文件并原子改名，再在事务中插入 artifact 元数据与 outcome 引用。若数据库提交失败则删除文件；进程崩溃留下的无引用文件在启动扫描时清理。删除事务先删引用与元数据，提交后删文件，扫描器清理遗留副本。
- Job 的首次运行、直接后继、outcome 和交付记录各自符合 [§4.6](#46-后台-job) 的条件。失败或取消的终态原因可读，覆盖证据保留实际运行归属。
- 图谱的 Source、provenance、coverage 和推理引用满足 [§4.7](#47-知识图谱记录) 与 [§5](#5-删除与来源贡献) 的完整性。Practice 判读和学习者状态留在会话。
- 模型槽和搜索连接引用有效连接，专用密钥与普通记录隔离。Usage 的 owner 恰有一个，重复请求不会重复累加，缺失与未定价状态在读取时保持原意。
- 学习库导出读取一致的 SQLite 快照，输出带 `schemaVersion` 的逻辑 JSON 包与 artifact 文件，不包含 Provider 凭据。恢复先校验包和 artifact，再在事务中写入所有记录；校验或写入失败时不提交半个学习库。
- Session 删除使用 `ON DELETE CASCADE` 清理纯子记录及侧线程子会话。Import 与所属 Job 随会话删除；共享导入 Source 的保留与删除规则见 [§5](#5-删除与来源贡献)。删除侧线程时，服务在同一事务中清理父会话引用该侧线程的返回记录。图谱 provenance 与 Job 来源级联由服务端在同一事务中执行，维持 premise、conclusion、Source 与 Job 引用完整。删除事务提交后才删除 artifact 文件；文件清理失败由启动扫描再次处理。
- SQLite schema 升级按连续 `user_version` 执行单个事务迁移。迁移失败时回滚并保留原数据库，未知的 `payloadJson` 字段在读取和导出时原样保留。

## 7. 待决项

待决项属于持久记录与引用。公开操作和传输见[接口契约 §9](interface-contracts.md#9-实现前待决项)。

| 待决项 | 影响范围 |
| --- | --- |
| 各 Job kind 的专属 payload、artifact 媒体类型白名单和单体大小上限 | 对应后台能力实现前 |
| Provider 专用请求字段与认证部分失败补偿 | Provider 适配实现前 |
| 图谱更正、拆分和合并的用户操作、冲突解决界面与并发回执 | 图谱维护 UI 实现前 |
| 文件历史版本引用界面 | 文件引用 UI 实现前 |
| SQLite schema 的迁移脚本内容与导出包压缩容器 | 首次实现迁移和导出前 |
| 会话列表、图谱和 Job 查询的分页参数与 UI 投影细节 | 对应查询 UI 实现前 |

### 文件身份与续做

同一已登记授权路径与相同字节哈希复用 `sourceId`，每次用户主动导入仍创建新的 `importId`。`sourceId` 标识确定的内容版本；不同字节哈希对应新的 `sourceId`，用户确认新版本后，新 Import 关联新 Source，旧 Source 保留供既有 anchor 使用。用户重新定位同一版本时，同哈希更新 locator。PDF anchor 绑定 `sourceId` 所标识的内容哈希及从 1 开始的页码。粘贴文本 anchor 使用 Unicode code point 偏移。续做只复用可核验的文件版本、任务范围和已提交 coverage，缺少证据时按当前请求范围重新处理。
