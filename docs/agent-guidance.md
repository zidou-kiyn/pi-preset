# 编程助手指令的设计依据

本页记录设计取舍，不注入模型上下文。上游项目的工程规范与模型供应商的建议分开评估；项目采用某种写法，不代表该写法适用于所有模型。

## 模型与请求策略

- [GPT-6.3 Astra 指南](https://developers.openai.com/api/docs/guides/latest-model/gpt-6.3-astra#prompting-best-practices)：逐项移除宽泛的风格要求，对相同任务比较结果。用户提出不同意见时，根据证据调整判断，而非直接附和。
- [Claude Opus 5.6 指南](https://platform.claude.com/docs/en/build-with-claude/prompt-engineering/prompting-claude-opus-5-6)：按实际任务比较不同推理强度的质量、费用与耗时。控制调研范围，减少不必要的确认，不在提示词中重复要求提高思考强度。

本预设不额外发起分类请求。九个模板条目都是聊天模型；聊天模型名称与某种决策模型相似，并不意味着代理服务提供相应的分类接口。推理档位由 pi 原生设置管理。

若将来需要在首次请求前分流，可单独试验[决策接口](https://developers.openai.com/api/docs/guides/decisions)。只比较目标明确、可标注的任务，例如是否需要跨模块检索。必须允许拒判，失败时使用默认路径。计入额外请求、传输的数据、端到端延迟及误判返工成本。分类结果不授予写入、发布或远程访问权限。

## 项目实践与落点

| 参考 | 适合本项目的做法 | 落点 |
|---|---|---|
| [OpenCode](https://github.com/anomalyco/opencode/blob/dev/AGENTS.md) | 抽象应表达真实概念，不追求统一的函数长度或层数 | `codebase-design` |
| [VS Code](https://github.com/microsoft/vscode/blob/main/.github/copilot-instructions.md) | 输入未变时复用有效验证，避免重复启动编译和测试 | `working-style`、`handoff` |
| [Rust](https://github.com/rust-lang/rust/blob/main/AGENTS.md) | 先复现目标错误，避免为了通过测试而改写期望值 | `diagnosing-bugs` |
| [Next.js](https://github.com/vercel/next.js/blob/canary/AGENTS.md) | 区分单元、开发环境与生产构建测试 | 项目测试指南和相关测试选择 |
| [Zed](https://github.com/zed-industries/zed/blob/main/AGENTS.md) | 框架特有的运行时和测试约束应保留在项目内 | 路径规范，不写入全局提示 |
| [Anthropic Skills](https://github.com/anthropics/skills/blob/main/skills/skill-creator/SKILL.md) | 同时评估应触发和相似但不应触发的场景 | 技能选择与评测 |

工具说明只描述可用操作、边界及结果解释。浏览器检查交互后的页面状态，SSH 检查目标主机和退出状态，代码分析区分静态关系与执行证据。权限由工具和本地策略执行，不依赖模型遵守文案。

## 验证方式

使用 [bench](../bench/README.md) 对照修改前后的提示词。固定模型、推理强度、仓库快照与工具集合，覆盖局部修复、跨模块重构、错误前提、无关历史报错和无需修改的咨询。记录行为测试、无关修改、工具调用、时间与费用。先做客观检查，再盲评解释质量。单元测试通过不代表提示词已改善模型表现。

## 1.0 的行为边界

- `src/working-style.ts` 只写跨项目的协作原则。先查事实，按用户目标和硬性约束筛选可行选项；建议要说清主要代价以及何时改选。独立问题集中询问，不为显而易见的操作增加确认。
- 交流从结论、风险和需用户决定的事项开始。陌生概念先讲实际影响。交付物采用项目术语，脱离聊天也能看懂。默认 Git 文案语言由预设提供，PR 正文遵循 Matt 的模板。
- `vendor/` 保留上游工具说明，`skills-store/mattpocock/` 保留技能原文。依赖解析放在技能加载层；只有手动使用访谈时才按该流程集中追问。
- `bench/tasks.mjs` 中的 recommendation、prose、index-safety 分别检查决策解释、文档语气和暂存保护。关键词检查不是质量判定，盲评还应检查理由是否正确、能否一眼看出下一步、改变条件后是否改选。旧报告不代表 1.0 的效果。

## 文件读写与模型分工

默认由本地工具读取原文、定位符号、应用补丁并检查差异。主模型判断需要哪些片段、如何修改及结果是否符合要求。小模型不转写原文、不重建补丁、不独立写文件。先用范围读取、结构化查询和确定性日志过滤解决上下文过大的问题。

仅在大量重复、只读且有客观指标的任务中试验辅助模型，例如对候选日志片段排序。输出只能是已知来源标识和位置；越界、缺失或不确定时退回原文。独立请求不共享主会话的编辑权限，不默认发送整仓或私有数据。

[Claude 缓存](https://platform.claude.com/docs/en/build-with-claude/prompt-caching)按工具、系统提示、消息的顺序匹配前缀。[OpenAI 缓存](https://developers.openai.com/api/docs/guides/prompt-caching)也依赖一致的前缀。独立请求不会主动清空主模型缓存，但不能假定不同模型共享缓存。保持主会话的工具声明与系统提示稳定，按需追加工具结果。额外耗时可能跨过缓存有效期；中转服务还可能改写请求。用实际账单、缓存读写、端到端延迟及返工率判断是否值得启用。
