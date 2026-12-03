# GLOSSARY

Tutorail 的领域词汇。写 issue 标题、测试名、提案、prompt 时用这里的词；只在「使用约束」允许的范围内延伸含义。
来源：立项设计表的「术语与常见坑」一表（25 表模板中的第 21 表），已并入本文件维护。

| 术语 | 定义 | 使用约束 |
| --- | --- | --- |
| **Learning Agent** | 通过对话、结构化问题和受限工具动态测量理解并组织学习过程的系统 | 价值看学习者能否独立应用，不在解释字数 |
| **Prober** | 教学前澄清目标、收集依赖概念上推理证据的角色 | 区分已展示、误解与未测边界；证据够用即交接，不代学习者确认掌握 |
| **Teacher** | 依据 Probe assessment 规划依赖地图、逐个推理步骤教学的角色 | 不把目标主题一次讲完；每步检查，失败先修复；地图可整体重写 |
| **Practice** | 独立于教学地图的练习会话，用未点名的问题练提取与迁移 | 练习结果是会话证据，不是全局掌握分；学习者明确继续才出下一题 |
| **Side thread** | 从主学习会话的某个位置开启、围绕局部问题展开的独立讨论 | 只带回学习者选择的摘要和来源，不覆盖主线状态 |
| **strand** | Probe 中一条需要收集证据的先修概念或依赖线索 | 每条 strand 独立记录 assessment 和学习者回答引用 |
| **Probe assessment** | Prober 按依赖 strand 归纳「能推理什么 / 哪里不确定」的交接工件 | assessment 取 `demonstrated`、`misconception`、`untested`；回答质量 `guess` 不等于掌握结论；必须回指有效学习者回答 |
| **Plan tree** | 从当前理解到目标的粗粒度依赖 DAG | 是路线不是课件；节点与 reasoning step 不一一对应；允许整体改写 |
| **Reasoning step** | 单次教学推进的最小可理解推理动作，属于计划中的一个节点 | 一步讲完设对应检查；失败后的修复和复测仍属于同一步骤，检查通过后才结算 |
| **Prediction / Check** | Prediction 按步骤需要收集讲解前的预期；Check 在讲解后检查当前 reasoning step | 创建了 Prediction 时须先于讲解；用 `predict` / `check` 类型并绑定有效 `stepId` |
| **Held / Untested** | Held＝能把命题当作不证自明的基础；Untested＝尚无足够观察 | 未测不等于缺口；不从单次正确选择推断 Held |
| **Proposition** | 图谱中可独立表述的知识命题节点 | provenance 表示来源关系，核验状态另取 `unverified`、`verified` 或 `disputed`；不记录学习者掌握状态 |
| **Reasoning chain** | 一组前提共同推出结论的论证记录 | 前提与结论关联命题并合并来源；推理关系本身要能被检查 |
| **Provenance** | 命题或推理链回到会话消息或导入资料的来源关系 | 表示可追溯性，不单独表示内容已核实；删除按来源贡献处理 |
| **Source availability** | 当前设备能否读取来源对应的内容 | 反映本地访问情况，不决定来源关系或已记录知识是否有效 |
| **rung** | Practice 中已用提示的最高层级 | `0` 无提示，`1` 注意力提示，`2` 关系或子目标，`3` 部分解法 |
| **missClass** | Practice 中对主要解题断点的分类 | 取 `retrieval`、`discrimination`、`execution`、`concept_structure`、`unknown` 或 `none` |
| **E0** | 由人工维护应用代码、提示词、工具、路由和学习策略的迭代阶段 | 不执行未经人工批准的在线策略更新 |
| **L4** | Agent 组织探测、规划和逐步教学，学习者提供目标与证据并决定是否继续的协作分工 | Agent 不替学习者声称已掌握或确认目标 |
