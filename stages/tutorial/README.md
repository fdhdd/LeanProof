# LeanProof 五阶段教学快照

这些目录是为讲解开发步骤整理的教学快照，不是仓库历史提交。01 至 04 展示逐步增加的能力，05 对应当前可运行实现。阶段编号不表示 DSH 内部的启动顺序。

| 阶段 | 新增内容 | 输入与输出 | 验证依据 |
| --- | --- | --- | --- |
| 01 最小入口 | name、apply、effect | Profile 挂载 → 初始化日志 | 真实 DSH Profile 输出 Stage01 initialized |
| 02 独立检查 | checker、CLI、子进程与原始结果 | 项目和文件 → 成功/编译失败 | 真实 Lean 成功、失败检查 |
| 03 配置 | Config 类型与运行时 schema | 项目目录和超时 → 已校验的初始化配置 | Profile 传入 12345 ms，在日志中核对；此阶段只展示配置初始化 |
| 04 工具定义 | defineTool 输入执行输出 | 文件参数 → 规范 JSON 与文本反馈 | 单独构造并执行定义；这里尚未调用 register |
| 05 注册挂载 | inject、tools.register、在途任务清理 | Agent 工具调用 → 检查、诊断及反馈 | 真实注册观察，完整 Agent 和生命周期记录见 reports/day3 |

从工程目录执行 `npm.cmd run stages:verify`。结果在 reports/day3/stage-evidence.json；每阶段的真实输出与结果均保留。编译产物统一写入 reports/day3/stage-build。

02 复用第一日原始检查模块，04 开始复用当前 src/checker.ts 以突出工具接口，05 包含当前生产模块。完整子进程实现不在每张代码页重复展开。

建议讲解顺序：入口由谁调用 → 普通函数能做什么 → 配置怎样改变行为 → 工具定义为什么还不能被发现 → register 和 inject 如何完成接入。
