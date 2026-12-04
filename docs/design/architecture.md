# Tutorail 架构设计

[设计导航](README.md) · [产品需求](prd.md) · [接口契约](interface-contracts.md) · [数据模型](data-model.md) · [评测与验收计划](validation-plan.md) · [术语表](../../GLOSSARY.md) · [代码目录与依赖方向](#代码目录与依赖方向)

## 代码目录与依赖方向

仓库代码按运行环境分层，再按业务能力组织。运行环境层隔离浏览器、Node.js 服务和 Electron 主进程的依赖；功能模块层聚合需要共同演进的行为与数据。目录结构表达目标模块边界，实现遵循下列职责和依赖约束。

```text
Tutorail/
├── app/
│   ├── api/
│   │   └── health/route.ts
│   ├── layout.tsx
│   ├── page.tsx
│   └── globals.css
├── electron/
│   ├── main.ts
│   ├── preload.ts
│   └── service-supervisor.ts
├── service/
│   └── server.ts
├── src/
│   ├── client/
│   │   ├── api/
│   │   ├── features/
│   │   └── ui/
│   ├── shared/
│   │   ├── contracts/
│   │   └── health/
│   └── server/
│       ├── learning/
│       ├── agents/
│       ├── jobs/
│       ├── knowledge/
│       ├── providers/
│       ├── research/
│       ├── credentials/
│       ├── settings/
│       ├── files/
│       ├── artifacts/
│       └── persistence/
│           └── sqlite/
│               └── migrations/
├── tests/
│   ├── client/
│   ├── shared/
│   ├── server/
│   ├── electron/
│   └── qa/
├── qa/
│   ├── contract-manifest.json
│   ├── verify-plan.json
│   ├── schemas/
│   │   └── verify-report.schema.json
│   ├── tools/
│   ├── fixtures/
│   └── decisions/
├── docs/
│   ├── agents/
│   └── design/
├── .github/
│   └── workflows/
├── .node-version
├── eslint.config.mjs
├── package.json
├── tsconfig.json
├── tsconfig.server.json
└── tsconfig.tests.json
```

| 目录 | 模块功能 |
| --- | --- |
| `app/` | Next.js 页面、布局和路由入口。页面组装客户端功能，API 路由将 HTTP 请求映射到服务端模块。 |
| `app/api/` | 应用命令和查询的 HTTP 路由适配，负责传输字段解析、认证上下文传递和响应序列化。业务规则由服务端模块执行。 |
| `electron/` | Electron 主进程管理应用启动退出、窗口生命周期和本机服务监督。 |
| `electron/preload.ts` | 为 Renderer 提供最小化的受信调用接口，只暴露 `app.getInfo` 与 `runtime.getStatus` 两项能力；同源 `/api/**` 请求由主进程注入能力凭据，令牌不下发。不暴露 Node.js API 或通用服务凭据，签名见[接口契约 §4.6](interface-contracts.md#46-桌面桥接)。 |
| `service/` | 本机服务进程入口，负责配置接收、就绪握手、关闭协调和主进程控制消息。 |
| `src/client/api/` | 通过本机 HTTP API 提交命令、执行查询、订阅 SSE，并把协议错误转换为客户端可处理结果。 |
| `src/client/features/` | 组合学习会话、计划与练习、资料与知识、后台任务和设置等用户流程。 |
| `src/client/ui/` | 提供可复用界面元素和 Markdown、LaTeX、Mermaid、题卡、计划图与产物的安全呈现。 |
| `src/shared/contracts/` | 定义 HTTP 请求与响应、错误、SSE 事件和进程间消息的跨运行环境数据契约及纯校验。 |
| `src/shared/health/` | 定义可移植的就绪状态类型与纯状态转换，不读取环境变量或访问服务资源。 |
| `src/server/learning/` | 拥有 Session 与 turn 工作流、学习阶段、探测、计划、逐步教学、练习和侧线程规则。 |
| `src/server/agents/` | 连接 Pi Agent 运行时，装配角色提示词和上下文，注册工具并执行角色与阶段门控。 |
| `src/server/jobs/` | 接纳、排队、调度和取消后台任务，记录运行状态，管理重试、成果和原会话交付。 |
| `src/server/knowledge/` | 管理 Import、Source、provenance、命题、推理链、图谱查询及经审核的合并与删除。 |
| `src/server/research/` | 组织搜索与网页读取，校验外部地址，保留可核对来源并形成研究成果。 |
| `src/server/providers/` | 管理模型连接、角色路由、Provider 认证与适配、能力声明、请求和 usage 映射。 |
| `src/server/credentials/` | 通过专用凭据存储保存和读取 Provider 密钥，向服务端适配器提供所需认证。 |
| `src/server/settings/` | 校验并管理应用设置、模型槽、任务预算、用户覆盖及其版本升级。 |
| `src/server/files/` | 执行授权目录内的文件访问和内容解析，监督 PDF、图像等解析工作及资源上限。 |
| `src/server/artifacts/` | 保存和读取生成产物，验证媒体类型与大小，并协调数据库元数据和文件生命周期。 |
| `src/server/persistence/sqlite/` | 管理 SQLite 连接、迁移、事务和 SQLite 存取适配。会话或学习策略由对应功能模块拥有。 |
| `tests/client/` | 验证客户端交互与 API 适配的可观察行为。 |
| `tests/shared/` | 验证跨运行环境契约和纯函数。 |
| `tests/server/` | 验证服务端业务流程、权限、任务恢复和 SQLite 持久化行为。 |
| `tests/electron/` | 验证桌面窗口、服务监督、权限桥接和进程退出行为。 |
| `tests/qa/` | 验证 QA 检查器、报告格式及其边界夹具。 |
| `qa/` | 存放契约清单、验证计划、报告 schema、检查工具、固定夹具和设计决策记录。自动生成报告写入忽略的产物目录。 |
| `docs/` | 维护产品需求、架构、接口、数据模型与评测验收等规范性设计。 |
| `根目录配置` | 声明运行时与包管理基线，配置 Next.js、Lint、各运行环境的 TypeScript 检查和统一验证入口。 |

允许的依赖方向如下。

```mermaid
flowchart TD
    page["app 页面"] --> client["src/client"]
    client --> shared["src/shared"]
    route["app/api 路由"] --> server["src/server"]
    service["service 进程入口"] --> server
    electron["electron 主进程与 preload"] --> shared
    server --> shared
    server --> sqlite["src/server/persistence/sqlite"]
```

`src/client/` 不得依赖 `src/server/`、`electron/`、Node.js 内置模块或 SQLite。客户端闭包检查从客户端入口追踪静态依赖，拒绝进入服务端模块。`app/api/**` 是允许进入 `src/server/` 的 HTTP 入口；页面文件只组装页面与客户端功能，不直接访问 SQLite 或 Provider。`src/shared/` 保持运行时中立，服务端专属的确定性逻辑留在 `src/server/`。

服务端功能模块可调用 SQLite 持久化实现及其所需的 Provider、文件和系统适配模块。持久化实现不反向依赖学习流程、Agent 或 Job。Electron 和服务进程入口负责构造运行环境并协调生命周期，业务行为留在服务端功能模块中。模块通过其稳定接口与测试交互，目录拆分不要求为每个文件或数据表单独创建抽象层。

根目录的 `tsconfig.json` 为 Next.js 和类型感知 `projectService` 提供标准项目，涵盖仓库 TypeScript 源码。`tsconfig.server.json` 编译服务端、Electron 主进程和共享模块，并排除测试；`tsconfig.tests.json` 单独检查测试代码并使用 Node.js 类型。`qa/` 下的检查工具独立于应用运行时代码。Node.js 基线、包管理器、Lint、类型检查、测试和构建由同一验证入口与 CI 执行。

## 1. 系统总览

Tutorail 是桌面优先的单用户本地应用。学习流程、会话数据和个人知识图谱由本机应用管理，模型和研究依赖由学习者配置。首版架构覆盖 UC1–UC4，包括学习和迁移练习、独立侧线程、资料临时引用与持久导入、图谱纠错与拆分合并、来源删除与复用、研究/视觉/演示，以及数据导出、恢复和清空。各能力的产品验收见[产品需求](prd.md)。

```mermaid
flowchart TB
    subgraph device["学习者设备"]
        ui["Electron · React 界面"]
        api["Next.js · 本机 API"]
        study["学习编排与 Agent 工具"]
        jobs["Job 协调与 worker"]
        files["受限文件读取与解析"]
        state["SQLite 学习数据"]
        artifacts["本地产物文件"]
        gateway["Pi AI 模型适配"]
        secrets["专用凭据存储"]

        ui -->|"提交操作、查询"| api
        api -->|"会话 SSE"| ui
        api --> study
        api -->|"资料导入"| jobs
        api -->|"设置与数据管理"| state
        study -->|"异步派发"| jobs
        study -->|"重建上下文、追加记录"| state
        jobs -->|"事务写入状态与索引"| state
        jobs -->|"保存大体积产物"| artifacts
        study --> files
        jobs --> files
        study --> gateway
        jobs --> gateway
        secrets -->|"连接认证"| gateway
    end

    gateway -->|"必要上下文"| model["用户选用的外部模型 Provider"]
    jobs -->|"研究查询与网页读取"| web["搜索服务及来源网站"]
```

模型适配层也可连接用户配置的本机模型端点。图中的搜索、网页读取和模型请求分别经过对应的权限与数据边界。

## 2. 部署与模块边界

| 层 | 选型与职责 |
| --- | --- |
| 桌面与界面 | Electron 桌面包内运行 Next.js 的 Node.js 服务，React Renderer 提供连续对话、计划地图、题卡、任务状态、图谱与设置。普通讲解使用 Markdown、LaTeX、Mermaid，结构化产物按权限投影为原生界面组件。浏览器模式作为本机开发和备用入口。 |
| 本机应用服务 | Next.js 服务端路由承接同源 HTTP JSON 命令与查询，Renderer 通过 `fetch` 接收会话 SSE。服务端负责权限检查、状态操作、会话与 Job 投影。SSE 复用已有业务快照，重连机制见[第 4 节](#4-流式同步与恢复)。 |
| Agent 运行时 | Pi Agent Core 承接模型工具循环，应用负责阶段门控、构建上下文、会话持久化、流式同步和中断恢复。SDK 中的 Agent 随轮次重建，业务状态由应用记录承载。Pi 原生 AgentTool 以 TypeBox 声明输入，执行层另校验会话状态、引用与权限。 |
| 本地数据 | 设置使用 JSON，Session、transcript、PlanSnapshot、Usage、Job、Import 和知识图谱记录存入嵌入式 SQLite（better-sqlite3 使用 Node-API，同一二进制由开发 Node 和 Electron 内嵌 Node 加载，运行时探针验证版本及数据库读写），不部署独立数据库服务。大型产物存于本地产物目录，以 artifact ID 在 SQLite 中索引。学习库导出使用带 schema 版本的逻辑 JSON 包。 |
| 模型与凭据 | Pi AI provider adapters 封装请求、流式输出、能力、认证、usage 与错误。专用凭据服务按连接管理密钥，适配器只在服务端取用。连接和任务路由见[第 5 节](#5-模型连接与任务路由)。 |

Electron 将界面与本机服务一同交付。Next.js 提供同一套本机 HTTP JSON API、SSE 和浏览器开发入口，Electron 主进程负责启动、就绪检测、能力凭据注入和退出协调。发布需提供与目标平台和 CPU 架构匹配的 SQLite 原生模块，并处理签名和适用的公证流程。

Renderer 只通过本机 API 访问业务状态，桌面能力只经 preload 的受信桥接调用；资料读取、Job 执行、图谱更新与凭据取用均由服务端管理。SQLite 由单一本机服务进程持有，启用 WAL 与外键约束，写入统一经过会话/数据写入协调器。结构变更使用版本化迁移并记录于 `PRAGMA user_version`。文件产物与数据库记录之间的写入和清理规则见[数据模型](data-model.md)。

### Next.js 本机服务的选型依据

Next.js 保留服务端路由和 SSE，使桌面版与浏览器开发入口共用 API 与业务服务，便于用 HTTP 协议测试隔离状态操作。Electron 主进程承担服务子进程生命周期，启动失败时不开放 Renderer 的业务操作，退出时等待事务结束并关闭 SQLite。IPC 直连 Electron 主进程可减少子进程与端口管理，但会分叉浏览器入口和桌面 API；首版保留 Next.js，以共享 API 为优先。

| 方案 | 收益 | 成本与迁移影响 | 选择 |
| --- | --- | --- | --- |
| Electron 内 Next.js 本机服务 | 桌面与浏览器入口共用 HTTP JSON、SSE 和业务服务，API 可独立协议测试 | 需要处理子进程启动、localhost 端口、能力凭据与关闭顺序；由 Electron 主进程监督 | 首版采用 |
| Electron 主进程 IPC | 单一桌面进程，减少本机 HTTP 端口和服务子进程 | 浏览器入口需要另一套 API adapter，流式协议与桌面接口分叉，现有 HTTP 契约需迁移 | 暂不采用 |
| Electron 主进程 HTTP | 保留 HTTP/SSE 和单进程生命周期 | 服务端路由从 Next 移入主进程，浏览器入口仍需独立服务 adapter，桌面依赖 Electron 主进程启动 | 暂不采用 |

## 3. 学习编排

| 角色 | 职责和状态约束 |
| --- | --- |
| Prober | Teach 会话先澄清目标，按依赖 strand 收集具体的学习者回答。交接时程序校验回答引用和未决问题。Assessment 使用 `demonstrated`、`misconception`、`untested`；猜测作为证据质量标记，不与掌握状态混用。 |
| Teacher | 以 Probe assessment 建立最小依赖 Plan tree。程序解析受限 Mermaid 子集并校验节点、边端点和 DAG，计划可整图替换。Teacher 以 `step_start` 建立带服务端 `stepId` 的教学步骤，`quiz` 和 `explain` 绑定该步骤及接纳时有效的计划快照与节点。通过检查后以 `step_complete` 结算该步骤。学习者通过对话表达接受方向或要求调整。Prediction 按步骤需要选择，创建后先于讲解；Check 随后进行，断点修复后才继续。 |
| Practice | 独立于教学计划出题，先保存题目和解法，再观察学习者推理并逐级提示。同一会话最多一个活动题，到结题时才展示解法，学习者明确继续后才出下一题。 |
| 侧线程 | 学习者可从 Teach 或 Practice 主会话的持久位置开启独立会话。侧线程只读使用锚点及更早的主线记录，并拥有自己的 transcript、待答交互和前台 turn。学习者可显式将带来源 entry 的摘要写回主线；该动作不启动模型 turn。父会话删除时级联删除侧线程及其返回记录。 |
| 后台角色 | Researcher、PDF Reader、Visual Maker、Demo Builder、Extractor、Auditor 按派发职责和隔离上下文工作。协调器负责接纳、并发和交付，结果通过原会话回到学习流程。 |

会话阶段、待回答交互、reasoning step 和计划位置由 transcript、工具记录与计划快照推导。应用校验阶段、证据引用和计划结构，并在本机服务端按选项 ID 确定性判分。正确答案和解释在学习者作答前不进入客户端投影。自然语言探测、解释、路径规划和自由回答判断由模型承担。普通对话中的方向接受与 Practice 继续由 Agent 按 prompt 识别，不作为程序级工具门控。角色工具集和阶段门控见[接口契约](interface-contracts.md#5-agent-角色与阶段门控)。

## 4. 流式同步与恢复

### 前台轮次与会话写入

同一会话串行完成查重、活动轮次检查与输入落盘。接纳后，应用从持久化会话记录重建该轮 Pi Agent，并按阶段选择模型、提示词与工具。

前台消息、工具结果、权威事件和后台交付共用本会话的串行写入器，按持久化顺序分配 transcript 序号。完成、取消与恢复竞争同一轮次的结算，每轮最多保存一条结算记录，以首次落盘为准。模型调用展示待答交互后结束该轮并结算为 `waiting`，交互保持持久待答状态。答案或普通文字以新 turn 接纳，服务端按原 `toolCallId` 补齐工具结果并从 transcript 重建模型视图。重启时先补记已接纳、尚未结算轮次的中断，再恢复待答交互并提供快照。可观察行为与回执见[前台 turn 时序](interface-contracts.md#42-前台-turn-时序)。

### 快照与实时订阅

会话订阅在同一同步点登记，并取得会话和关联 Job 的一致快照。服务端先发快照，再按顺序排空该连接的内存更新队列，随后继续推送实时内容。连接内编号用于发现缺失更新，队列容量到达上限时释放慢连接。订阅独立于前台 turn 和 Job 的执行生命周期。

重连复用 transcript 与 Job 记录生成新快照，省去独立的持久事件日志。连接中断期间只出现于内存的 token 增量无法补播，后续已落盘消息可对齐界面。投影与事件格式见[会话 SSE 订阅](interface-contracts.md#43-会话-sse-订阅)。

### 后台执行与结果交付

Job 先落盘，再派给本机服务进程所有的 worker 池。独立的后勤工作可并发。执行状态与成果分开保存。PDF 与图片解析使用由服务监督的短生命周期子进程。可交付成果落盘后，原会话的串行写入器追加交付记录。客户端按 outcome ID 读取成果，后续 Agent turn 可通过受权限约束的读取工具按需读取。只欠交付时复用已保存成果。

Renderer 重载与 SSE 重连不改变后台任务。服务进程重启或整应用退出后，`queued` Job 保留并重新调度；`running` 或 `canceling` Job 一律结算为 `error`，原因是 `interrupted`，不接管旧 worker。解析子进程只经服务监督的 IPC 通道提交结果，通道断开时停止，服务只接纳仍处于可写状态的 `jobId`。已完整落盘的 outcome 保留并补交付，其他运行由学习者显式重试。输入版本一致且原完成范围可核实时，重试只补缺口。输入已变或证据不足时，按当前输入重新处理。

运行中的会话互斥、写入和 worker 调度由同一个本机服务进程协调。进程重启后，已落盘的提交、轮次结算、待答交互、PlanSnapshot 和 Job outcome 仍可用于恢复。并发初值、订阅队列容量和任务超时需结合设备、Provider 限流及文件规模验证。重试与交付的可观察行为见[后台 Job 的运行与交付](interface-contracts.md#44-后台-job-的运行与交付)。

## 5. 模型连接与任务路由

已配置的模型槽各绑定一个可复用的 Provider 连接和所选模型。同一 Provider 可建立多个连接，多个槽可共享同一连接。各 Provider 适配器声明并执行自己支持的认证流程，管理对应的 API key 认证、订阅或 CLI 登录。自定义端点与本机模型沿用连接边界。密钥替换沿用连接，更换 Provider 或端点建立新连接。认证和连接管理见[接口契约](interface-contracts.md#provider-连接与模型槽)，设置与凭据记录见[数据模型](data-model.md)。

| 槽位 | 使用角色 | 能力与预算 |
| --- | --- | --- |
| Strong | Prober、Teacher、Practice、侧线程 | 支持稳定的多轮推理、工具调用和流式输出。侧线程允许角色覆盖，模型使用 Provider 默认参数与用户设置的 thinking 和输出预算。 |
| Cheap | Researcher、Demo Builder、Extractor、Auditor | 使用隔离的任务上下文，允许角色覆盖。按角色设置 thinking 与输出预算。 |
| Vision | PDF Reader、Visual Maker、用户图片预处理 | 仅选用支持图像输入的模型，允许角色覆盖。用户图片先由 Vision 生成可审阅的文字提取结果，再进入 Strong 上下文。PDF 页图与用户图片计入模型输入预算，按模型能力限制页数与尺寸。 |

启动模型前检查槽位和模型能力。槽位缺少配置时提示用户完善设置，所选模型失败时保留已保存的内容并说明失败。用户可重试并主动切换模型或 Provider。视觉能力失败时可继续使用文字和原始资料。模型与搜索服务各自报告失败状态。

研究在当前推理需要核实陌生、长尾或时效性事实时调用，已知 URL 读取独立于搜索能力。Tavily、Brave、Exa、Firecrawl 是立项设计列出的搜索或抓取候选，具体动作和认证方式以适配器验证为准。Ollama 归入本机模型运行时与 Provider。按任务上下文预算截取必要查询与结果。研究简报保留可打开的 URL 和来源信息，网页内容与搜索片段保持可区分。

## 6. 资料与知识图谱

| 数据流 | 本地处理与产物 |
| --- | --- |
| 临时引用资料 | 粘贴文本作为会话输入。学习者明确选择或引用本机文件后，受限只读工具按需读取文件片段、页图或图像。读取结果保留在相应会话或 Job，供当前学习使用。 |
| 持久导入资料 | 显式导入笔记、粘贴文本和 PDF 时，在当前会话创建 Import 与 Source 记录并交给后台抽取管线。原文件按只读授权读取，粘贴文本保存为本地内容对象并以字符范围锚定。PDF 转 Markdown 并尽量保留位置线索。扫描页缺少 OCR、损坏或超限时记录实际 coverage。删除来源只删除应用记录与副本，不删除用户原文件。 |
| 从教学会话抽取 | `completed` 或 `waiting` turn 结算后，按 `(sessionId, turnId)` 去重抽取其中完整的 Teacher 消息。会话 Source 以 Teacher 讲解 entry 为 provenance 锚点。失败、中断和取消的 turn 不触发抽取。 |
| 构建与复用图谱 | Extractor 默认产生 `unverified` 命题和推理链。Auditor 生成等价身份审核记录，确定性 merger 仅执行已审核合并并保留 alias。coverage 关联实际处理的 Job run。后续探测、规划与练习按目标和学习者明确选择读取关联内容。 |
| 外部资料与多模态产物 | 外部网页的临时引用保留在会话或 Job。Researcher 交付来源简报。Visual Maker 生成静态图或标注，关系图优先使用 Mermaid。Demo Builder 构建并检查交互演示。产物回到当前问题，后续用理解检查确认学习者能解释其中的关系。 |

情景记忆保留学习过程，语义记忆以有 provenance 的命题和推理链组织个人知识。首版按会话、命题、来源和图谱关系查询，结合授权文件搜索。结构查询可直接核对推理关系和来源，并省去向量索引维护及 embedding、rerank 调用的开销。代价是大量资料中的语义召回有限。Auditor 先按规范化 statement 哈希召回精确候选，再按 trigram 相似度提供有限候选。审核建议持久化，学习者或 operator 批准后，程序确定性地合并并改写所有引用和 alias。

学习者可以更正、拆分或合并图谱记录，也可以删除会话或资料的来源贡献。Source 有效性由本地记录与可解析 anchor 决定，外部原文件缺失只改变来源可用状态。删除来源后清理其 provenance 和 coverage；命题失去全部 provenance 时删除命题，引用该命题作为 premise 或 conclusion 的 ReasoningChain 一并删除。学习记录由用户主动清理。SQLite 事务保证记录级联原子性，文件产物在事务提交后清理，启动时移除无数据库引用的孤儿文件。学习库导出为 schema 版本化 JSON 包，恢复时校验记录与产物后在事务中提交。外部原文件不随删除或导出操作改写。

文件引用重新定位与后台 Job 恢复是两个操作。用户重新定位文件时比较 SHA-256，匹配时更新 locator，不匹配时创建新版本并由用户确认。Job 续做按已保存的输入版本和 SourceCoverage 判断，规则见[接口契约](interface-contracts.md#44-后台-job-的运行与交付)。

## 7. Prompt 与上下文

### 提示词装配

`system-prompt.md` 保留共用学习目标与准确性约束。Prober、Teacher、Practice 的教学准则分别存放并按编号组织，公共片段按角色白名单装配。执行时分别注入已声明工具、工具结果、当前会话消息、必要的计划和图谱内容以及授权的资料摘录。角色提示规定证据、教学和提问方法，程序负责工具权限、状态与写入。网页、文件与插件产物按待分析材料处理。

角色提示要求一次呈现一个必要的推理步骤，遇到关键歧义时请学习者明确目标，按需核实长尾事实，并将题目、计划和任务状态交给实际工具与渲染器。默认提示词源文件以英语为主，首发语言覆盖由同一教学任务的中英对照评估确认。工具说明可保留与 schema 一致的最小格式样例，新增教学样例由人工筛选、脱敏与验证。

### 上下文预算

每轮从持久 transcript 生成模型视图，守住系统与角色提示、当前工具契约、当前推理步骤、待答问题、计划和必要证据。先裁剪无关图谱材料及旧工具结果，再将较旧会话压缩为摘要，保留最近对话原文。原始会话留在本机。按任务裁剪图像、页图与文件片段，避免把完整资料重复传给模型。

对模型窗口 `W`、输出预算 `O` 和请求固定开销 `F`，输入预算为 `min(150,000, W - O - F)`。`F` 按实际系统与角色提示、工具 schema、当前计划和交互估算，并加 4,096 tokens 安全余量。最近原文目标为 `min(20,000, 输入预算)`。当可用输入预算低于 4,096 tokens 时拒绝该模型配置并提示更换模型。示例中的 `F=8,192` 已包含 4,096 tokens 安全余量。32,768 窗口与 4,096 输出预算得到 20,480 输入预算，65,536 窗口与 8,192 输出预算得到 49,152，131,072 窗口与 16,384 输出预算得到 106,496。实际输入输出和成本用 Provider usage 校准。

### 版本与评测

E0 由人工管理代码、默认提示词、工具、路由及学习策略。默认 Prompt fragments 随应用 Git 版本发布。用户可显式启用本地 prompt override，关闭后加载应用默认版本，权限继续由应用代码执行。发布或回退应用前验证本地记录格式和迁移兼容性。

知识图谱增长体现本地记忆积累。教学策略改动通过人工审核、协议回归与独立教学和迁移评测验证。形成性反馈、样本用途、保留与第三方传输采用明确、可退出的同意流程。候选策略在判分样本和使用授权齐备时，以隔离的离线评测对照。判分与采样方法见[评测与测试](validation-plan.md#评测与测试)。

## 8. 权限与隐私

- **本机服务。** 默认绑定 localhost。桌面 API 使用每次启动生成的受信窗口能力密钥，服务端限制 Host、Origin 和跨站写入。本机浏览器入口沿用本地权限边界，面向不可信网络的部署需要独立配置认证与隔离。
- **文件访问。** 服务端在用户授权目录内解析真实路径，检查路径穿越、符号链接、文件类型和资源边界。PDF 与图像按 worker 隔离处理，并支持超时和取消。具体大小、像素、页数与解析预算由原型测量。网页、文件和其他导入内容无工具授权能力。
- **模型与研究外发。** 用户显式选择并配置 Provider。模型请求可能包含本轮输入、所需历史、工具结果和图片或资料片段，按任务最小范围组装。搜索查询、网页抓取和模型请求分开说明目的地。远端的缓存、日志和保留由相应服务的政策决定，本地删除只处理设备上的记录。
- **凭据与展示。** API key 按连接存入专用凭据存储，自定义端点存非秘密地址。模型适配器在服务端认证，设置界面只读保存状态。应用管理的凭据不主动写入设置、提示词、transcript、日志、错误和诊断。用户输入、资料和模型输出可能含敏感信息，首版不扫描或改写学习内容。练习解法在结题前留在服务端，正确答案与解释在作答前不进入客户端投影。
- **生成内容。** Demo 运行于无 same-origin、无 Node 权限且默认禁网的 sandbox iframe，设置限制性 CSP。SVG 清理脚本、事件处理器和外部资源引用。生成内容始终按不可信材料处理。
- **网页读取。** 仅允许公共 HTTP(S) 目标。拒绝 loopback、私网、link-local、multicast、未指定和 metadata 地址。每次 DNS 解析和最多三次重定向后重新校验目标 IP，并连接到已校验的解析地址。限制请求时长、响应体积与解压后大小。
- **插件。** 仅发现用户明确安装并启用的扩展，保留核心插件标识。社区插件默认禁用，运行代码按受信任本地代码管理，能力范围由应用显式申明，输出按不受信任内容校验。插件宿主属于受信扩展边界，注册、权限授予和兼容机制在实现首个插件前冻结。
- **设备与数据。** 以每名设备用户的本地数据目录作为隔离边界。设备持有人管理磁盘加密和导出的本地备份。记录保留到用户主动删除或清空，应用升级和恢复遵守版本及完整性契约。试点通过条件见[里程碑](validation-plan.md#里程碑)，隐私与合规评审涉及的场景见[安全护栏](validation-plan.md#安全护栏)。

## 9. 观测与成本

- 应用内呈现活动任务、错误、上下文与模型 usage，记录会话、工具、Job 的必要时间戳和状态。敏感的 Provider 原始流事件仅在用户开启本地调试时记录，凭据仍须脱敏。默认观测留在设备，学习者反馈按显式同意流程进入评测。
- BYOK 费用由用户和所选 Provider 结算，设备运行成本由用户承担。usage 采用 Provider 实际返回或本地能可靠计算的数值。版本化的模型目录随应用发布，记录能力、上下文窗口和已知费率。用户覆盖优先，未知费率标 `unpriced`，缺失 usage 单独保留。订阅、CLI、本机和按量计费分别按真实使用情况核验。
- 通过 Strong/Cheap/Vision 分工、Provider 支持的 prompt cache retention、按需压缩上下文和裁剪工具结果控制开销。用户可调整模型、thinking 与预算并中止任务。按短、长会话和不同后台任务记录首响应、时长、输入输出、缓存、调用量与账单，建立 P50/P95 基线后再确定会话与每日限额、告警、超时和有限重试次数。重试只处理明确可重试的失败，保留每次运行的结果。

## 10. 构建与验证

本地开发、CI 与验证使用根目录 `.node-version` 声明的 Node.js 版本及 `package.json` 声明的包管理器版本。统一验证入口与 CI 对照声明值并在版本不一致时失败。打包后的本机服务运行在 Electron 内嵌的 Node.js 上，原生模块按产品运行时的 ABI 构建并验证。使用 Node test runner 与注入式引擎验证确定性的阶段约束、权限、协议和恢复行为。GitHub Actions 的 PR 与 `main` push workflow 获取完整历史，按事件提供的 SHA 计算变更，并以稳定汇总检查运行 `npm run verify` 和 Linux 窗口 smoke。`main` 仅接受 PR 与 squash merge，且必需汇总检查不允许管理员绕过。独立的手动发布 workflow 只接受可从 `main` 到达的候选 SHA，release 检查通过后生成未签名的 Linux x64 候选归档。桌面签名、其他平台安装包及分发单独管理。人工教学、图谱语义与独立迁移的验证方法见[评测与测试](validation-plan.md#评测与测试)。
