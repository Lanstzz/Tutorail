# AGENTS.md

Tutorail 的仓库级 agent 约定。

## 命令

在仓库根目录运行以下命令：

- `npm install` 安装依赖；
- `npm run dev` 启动 Electron 桌面应用和本机服务；
- `npm run lint` 执行类型感知的异步规则检查；
- `npm run typecheck` 检查应用、服务、桌面入口和测试的 TypeScript；
- `npm test` 构建应用并运行完整测试套件；
- `npm run build` 构建 Next.js 服务和 Electron 主进程。
- `npm run verify` 执行本地完整验证，CI 也只调用此入口。

## 网络访问

- 访问网络时，在命令环境中将 `HTTP_PROXY` 和 `HTTPS_PROXY` 设为 `http://127.0.0.1:7890`。

## 规则

1. **同一条纠正出现两次，就做成检查，而不是加一行规则。** 优先 lint、类型、测试、schema 校验；
2. **不确定就问，先方案后写码。** 设计评审可按五项一批确认。命名、数据形状、默认值、范围边界或 prompt 措辞仍有歧义时，一次澄清至多五个问题。实现按已批准的方案执行。
3. **不要过度设防。** 不为想象中的错误加规则；一条规则开始拦正常改动，就是规则错了，改规则。
4. **不要写注释，除非用户指定。** 注释腐烂的速度超出你的想象。一旦注释过期，后来的 Agent 会按照旧注释的指示行动。


## 约定

- 文档与 issue 用中文，代码标识符、文件名、schema 字段用英文。
- 提交信息用 Conventional Commits（`feat|fix|docs|chore|test|refactor(scope): 中文摘要`），一个提交只做一件事。

## 去哪读

设计与实现从[设计导航](docs/design/README.md)进入相应正文。评测、风险、成本核验与里程碑见[评测与验收计划](docs/design/validation-plan.md)。领域术语见[术语表](GLOSSARY.md)，issue 与标签约定见 `docs/agents/`。

## Agent skills

### Issue tracker

Issues live in this repo's GitHub Issues, driven by the `gh` CLI. See `docs/agents/issue-tracker.md`.

### Triage labels

The five canonical triage roles map 1:1 to GitHub label strings. See `docs/agents/triage-labels.md`.

### Domain docs

已采纳的决策直接更新所属设计章节。文档归属见[领域文档约定](docs/agents/domain.md)。
