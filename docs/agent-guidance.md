# 编程助手指令的设计依据

[pi-preset](../README.md)　/　[开发指南](development.md) · [技能加载与迁移](skills-store.md) · [行为评测](../bench/README.md)

本文是配置建议，不会注入模型上下文。预设不提供全局 Git 规范，也不会根据界面语言指定回复或提交文案的语言。

## 配置个人与项目偏好

跨项目通用的回复偏好写在 `~/.pi/agent/AGENTS.md`。团队的提交格式、PR 要求和验证方法写在项目根目录的 `AGENTS.md`。例如：

- 个人：简短问题直接回答。长篇工作报告最后用一两句话说明结果、遗留问题和我需要做的事。
- 项目：提交标题使用英文，正文解释变更原因；PR 列出实际运行的测试。

这些是可选示例，不是权限控制。需要起草 PR 时，可以显式调用 [`/skill:pr`](../skills-store/mattpocock/pr/SKILL.md)。

写作取舍参考 [Microsoft：重要信息在前](https://learn.microsoft.com/en-us/style-guide/top-10-tips-style-voice) 和 [Google：自然不等于照搬口语](https://developers.google.com/style/tone)。不规定每次回答的段数或格式。

## 指令应该放在哪里

| 层次 | 负责什么 | 不负责什么 |
| :--- | :--- | :--- |
| 个人指令 | 回复偏好、通用写作习惯 | 项目专属流程 |
| [工具说明](extensions.md) | 可用操作、参数边界和结果解释 | 根据一段文字授予权限 |
| [技能](../skills-store/) | 调试、TDD、方案访谈、PR 等具体流程 | 在每个任务中强制执行所有步骤 |
| 项目规则 | 本地术语、领域约束和构建方式 | 改写用户在其他项目中的偏好 |

## 比较不同的任务拆分方式

评估时分别比较：直接完成、只拆步骤、拆步骤后独立审查。保持起点、目标、模型、工具和预算可比，先看需求遗漏、越界修改和回归，再看人工返工、时延与费用。清楚的单点修改不一定值得额外委派。

## 模型与请求策略

- [GPT-6.3 Astra 指南](https://developers.openai.com/api/docs/guides/latest-model/gpt-6.3-astra#prompting-best-practices)：逐项移除宽泛的风格要求，对相同任务比较结果。用户提出不同意见时，根据证据调整判断，而非直接附和。
- [Claude Opus 5.6 指南](https://platform.claude.com/docs/en/build-with-claude/prompt-engineering/prompting-claude-opus-5-6)：按实际任务比较不同推理强度的质量、费用与耗时。控制调研范围，减少不必要的确认，不在提示词中重复要求提高思考强度。

本预设不额外发起分类请求。九个模板条目都是聊天模型；聊天模型名称与某种决策模型相似，并不意味着代理服务提供相应的分类接口。推理档位由 Pi 原生设置管理。

若将来需要在首次请求前分流，可单独试验[决策接口](https://developers.openai.com/api/docs/guides/decisions)。只比较目标明确、可标注的任务，例如是否需要跨模块检索。必须允许拒判，失败时使用默认路径。计入额外请求、传输的数据、端到端延迟及误判返工成本。分类结果不授予写入、发布或远程访问权限。

## 借鉴了哪些项目

项目规范与模型供应商的建议分开评估。以下是针对本项目选取的做法，不是对所有模型的通用要求。

| 参考 | 选取的做法 | 应用位置 |
| :--- | :--- | :--- |
| [OpenCode](https://github.com/anomalyco/opencode/blob/dev/AGENTS.md) | 抽象应表达真实概念，不追求统一的函数长度或层数 | `codebase-design` |
| [VS Code](https://github.com/microsoft/vscode/blob/main/.github/copilot-instructions.md) | 输入未变时复用有效验证，避免重复启动编译和测试 | 交接记录 |
| [Rust](https://github.com/rust-lang/rust/blob/main/AGENTS.md) | 先复现目标错误，避免为了通过测试而改写期望值 | `diagnosing-bugs` |
| [Next.js](https://github.com/vercel/next.js/blob/canary/AGENTS.md) | 区分单元、开发环境与生产构建测试 | 项目测试指南和相关测试选择 |
| [Zed](https://github.com/zed-industries/zed/blob/main/AGENTS.md) | 框架特有的运行时和测试约束应保留在项目内 | 路径规范，不写入全局提示 |
| [Anthropic Skills](https://github.com/anthropics/skills/blob/main/skills/skill-creator/SKILL.md) | 同时评估应触发和相似但不应触发的场景 | 技能选择与评测 |

工具说明只描述可用操作、边界及结果解释。浏览器检查交互后的页面状态，SSH 检查目标主机和退出状态，代码分析区分静态关系与执行证据。权限由工具和本地策略执行，不依赖模型遵守文案。

## 文件读写与模型分工

默认由本地工具读取原文、定位符号、应用补丁并检查差异。主模型判断需要哪些片段、如何修改及结果是否符合要求。小模型不转写原文、不重建补丁、不独立写文件。先用范围读取、结构化查询和确定性日志过滤解决上下文过大的问题。

仅在大量重复、只读且有客观指标的任务中试验辅助模型，例如对候选日志片段排序。输出只能是已知来源标识和位置；越界、缺失或不确定时退回原文。独立请求不共享主会话的编辑权限，不默认发送整仓或私有数据。

[Claude 缓存](https://platform.claude.com/docs/en/build-with-claude/prompt-caching)按工具、系统提示、消息的顺序匹配前缀。[OpenAI 缓存](https://developers.openai.com/api/docs/guides/prompt-caching)也依赖一致的前缀。独立请求不会主动清空主模型缓存，但不能假定不同模型共享缓存。保持主会话的工具声明与系统提示稳定，按需追加工具结果。额外耗时可能跨过缓存有效期；中转服务还可能改写请求。用实际账单、缓存读写、端到端延迟及返工率判断是否值得启用。

## 怎样判断改动有效

用[行为评测](../bench/README.md)对照修改前后的提示词。固定模型、推理强度、仓库快照与工具集合，覆盖局部修复、跨模块重构、错误前提、无关历史报错和无需修改的咨询。

1. **先看行为。** 任务有没有完成？有没有额外写文件、改变暂存区或泄露敏感信息？
2. **再看代价。** 对比工具调用、端到端耗时、费用和返工次数。
3. **最后盲评。** 推荐理由是否正确？下一步是否清楚？改变条件后是否会改选？

[任务集](../bench/tasks.mjs) 中的 `recommendation`、`prose`、`index-safety` 分别检查决策解释、文档语气和暂存保护。关键词检查不是质量判定，单元测试通过也不能证明模型表现改善。旧报告不代表 1.0.0 的效果。
