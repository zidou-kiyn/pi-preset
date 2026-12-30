# 开发技能入门

日常开发直接描述需求。要指定一种方法，用 `/skill:名称 需求`。`/skills` 可过滤本地列表，按会话、项目或全局启用技能。启用只改变可用范围，不等于立即发送请求。关闭后不会在每次启动时重新打开。

## 从需求到交付

| 场景 | 用法与影响 |
|---|---|
| 先讨论 | `/skill:grill-me 后台任务遇到交互提示怎么办？` 每轮集中提问并推荐答案，按编号回复或直接接受推荐。 |
| 讨论并记下来 | `/skill:grill-with-docs 设计凭据存储策略` 同时维护术语表和架构决策，可能写入仓库。两个入口共用 `grilling`，后者还加载 `domain-modeling`。 |
| 诊断和实现 | `diagnosing-bugs` 复现排错，`tdd` 用测试驱动实现，`codebase-design` 设计接口与模块边界。 |
| 交付 | `git-conventions` 统一 Commit、分支、PR 标题、Issue 和发布规范。`pr` 提供 PR 正文的 Summary、Evidence、Merge Danger。只写草稿时明确说“只起草，不提交或发布”。 |
| 交接 | `/skill:handoff 下一步验证升级兼容性` 将交接信息写入临时目录。`retro` 复盘并提出改进，可能修改项目规则。 |

## 其他入口

| 技能 | 适合的任务 |
|---|---|
| `ask-matt`、`wait-what`、`teach` | 选择 Matt 工作流、重讲上一条解释、结合项目学习。 |
| `research`、`prototype`、`to-questionnaire` | 调研并写入文档、用原型验证想法、整理待答问卷。 |
| `improve-codebase-architecture`、`code-review` | 生成架构报告、审查改动。可能生成文件或使用并行子代理。 |
| `setup-matt-pocock-skills` | 设置工单位置、标签、文档结构和项目指令。先核对将修改哪些文件。 |
| `to-spec`、`to-tickets`、`triage` | 发布规格、拆分工作项、处理 Issue 和 PR。可能写入本地或远端工单系统。 |
| `implement`、`implement-spec` | 按任务开发或多工作树并行推进，可能涉及提交、分支、子代理与 PR。先说明允许的操作范围。 |
| `wayfinder`、`wizard`、`writing-for-agents` | 管理跨会话决策、生成配置向导、编写技能或项目指令。执行脚本前先检查内容。 |

需要工单时可按 `setup-matt-pocock-skills → grill-with-docs → to-spec → to-tickets → implement → code-review → pr` 逐步使用。个人项目可以先选本地 Markdown，不必先接入托管平台。工作流不会自动按顺序启动；工具支持、授权和项目配置缺一不可。

## 来源与边界

收录 [mattpocock/skills @ 558baad](https://github.com/mattpocock/skills/tree/558baad362af1352fb24c7998d758ba15ed8d581/skills) 的 engineering 和 productivity 两组原文与配套文件，按技能名并列存放。未收录 misc 与 in-progress。代码适配在预设侧，不修改上游正文。`agent_bg` 的 `context: "fresh"` 不拼接父对话，但仍有本地工具权限，不是沙盒。

上游标注仅限用户调用的 16 项默认提供命令，不作为自动匹配项。其余未启用的技能可在菜单中开启。自动匹配依赖模型判断，不保证每次选中；有明确方法要求时请显式指定。详见[启用机制](skills-store.md)。
