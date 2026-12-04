# Tutorail

本地优先的个人学习 Agent：先探测学习者能从哪里推理，再规划最小必要依赖路径，每次只教一个推理步骤并检查，最后用无提示变式题验证迁移。

第一次了解项目，从[设计导航](docs/design/README.md)进入首版用例、系统架构和各专题文档。

## 当前状态

截至 2026-12-04，首版包含 Electron 启动骨架、本机 Next.js 服务和 SQLite 学习库的初始迁移。P0/P1 使用 Transformer 的注意力机制验证学习闭环。评测基准、未见变式题与继续或返工的判据待确认。

当前里程碑顺序为 P0 验证学习问题、P1 人工验证学习闭环、P2 交付首版本地可运行原型。各阶段的交付物和通过条件见[评测与验收计划的里程碑](docs/design/validation-plan.md#里程碑)。

## 本地启动

使用根目录 `.node-version` 指定的 Node.js 版本和 `package.json` 声明的 npm 版本。运行 `npm install` 安装依赖，再运行 `npm run dev` 启动桌面应用。应用就绪页会显示本机服务与 SQLite 迁移状态。数据库初始化和重开持久化由隔离 SQLite 测试验证，不需要配置模型 Provider。

## 参与

- 开始设计或实现前，阅读[仓库约定](AGENTS.md)。领域概念见[术语表](GLOSSARY.md)。
- 用 `gh issue list` 查看 GitHub Issues。跟踪流程和标签见 [Issue 约定](docs/agents/issue-tracker.md)与[分类标签](docs/agents/triage-labels.md)。
