# Tutorail 设计导航

本目录定义 Tutorail 的目标设计，代码实现应遵循这些设计约束。实现进度、CI 结果和发布状态由项目工作记录与自动化产物表达。

第一次阅读，先看[四个首版用例及验收条件](prd.md#3-首版用例与验收)，再看[系统架构图](architecture.md#1-系统总览)。

| 阅读目的 | 主文档 | 常用章节 |
| --- | --- | --- |
| 理解学习者的目标、操作和首版体验 | [产品需求（PRD）](prd.md) | [学习旅程](prd.md#2-学习旅程) · [本地数据、模型与用户控制](prd.md#5-本地数据模型与用户控制) |
| 查看模块如何协作、部署和恢复 | [架构设计](architecture.md) | [部署与模块边界](architecture.md#2-部署与模块边界) · [流式同步与恢复](architecture.md#4-流式同步与恢复) · [代码目录与依赖方向](architecture.md#代码目录与依赖方向) |
| 查 API、SSE 事件、工具回执和错误行为 | [接口契约](interface-contracts.md) | [会话 SSE 订阅](interface-contracts.md#43-会话-sse-订阅) · [错误码](interface-contracts.md#22-错误码) · [投影形状](interface-contracts.md#45-投影形状) |
| 查记录字段、来源关系、版本和删除约束 | [数据模型](data-model.md) | [实体关系图](data-model.md#3-关系概览) · [持久化待决项](data-model.md#7-待决项) |
| 准备验证样题、核对风险与成本、判断阶段是否完成 | [评测与验收计划](validation-plan.md) | [Transformer 注意力机制验证任务](validation-plan.md#p0p1-验证主题) · [P0–P5 里程碑](validation-plan.md#里程碑) |

学习角色、理解证据、计划节点和知识来源的定义见[领域术语表](../../GLOSSARY.md)。
