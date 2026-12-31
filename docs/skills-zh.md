# 开发技能速查

[pi-preset](../README.md)　/　[管理技能库](skills-store.md) · [默认与按需启用](skills-store.md#默认有哪些技能) · [指令设计](agent-guidance.md)

日常开发直接描述需求。要指定方法，用 `/skill:名称 需求`。找不到命令时先在 `/skills` 检查是否启用。

## 先选对讨论方式

**只讨论方案**，每轮集中回答几个有关联的问题。可以按编号回复，也可以直接接受推荐。

```text
/skill:grill-me 后台任务遇到交互提示时，应该暂停、回到前台还是直接失败？
```

**讨论并记录决策**，适合需要团队复用的设计。这个入口可能写入术语表和架构决策记录。

```text
/skill:grill-with-docs 明确后台任务的暂停和恢复语义，先列出准备修改的文档。
```

两个入口都使用 `grilling`，后者还加载 `domain-modeling`。只想讨论时，选第一个。

## 按任务选择

以下五项默认允许模型按需选择。是否触发由模型判断，有明确要求时请直说。

| 任务 | 技能 | 例子 |
| :--- | :--- | :--- |
| 复现排错 | `diagnosing-bugs` | 先复现超时，再判断是任务退出还是日志没有刷新 |
| 测试驱动 | `tdd` | 先写能复现问题的失败测试，再做最小修复 |
| 模块设计 | `codebase-design` | 找出调用方需要了解过多内部细节的接口 |
| Git 规范 | `git-conventions` | 起草提交标题和正文，不执行提交 |
| PR 正文 | `pr` | 用 Summary、Evidence、Merge Danger 写草稿，标明未验证项 |

### 仅由你主动调用

| 场景 | 技能 | 注意事项 |
| :--- | :--- | :--- |
| 讨论 | `grill-me`、`grill-with-docs` | 是否要写文档，见上方示例 |
| 学习 | `ask-matt`、`wait-what`、`teach` | 选择工作流、重新解释、结合项目学习 |
| 建立约定 | `setup-matt-pocock-skills` | 设置工单位置、标签、文档结构和项目指令 |
| 整理决策 | `to-questionnaire`、`wayfinder` | 整理待答问题、管理跨会话决策 |
| 架构评估 | `improve-codebase-architecture` | 可能生成报告或启动子代理 |
| 规格与工单 | `to-spec`、`to-tickets`、`triage` | 可能写入本地或远端工单系统 |
| 实施 | `implement`、`implement-spec` | 先明确工作树、分支、提交和 PR 的授权范围 |
| 交接复盘 | `handoff`、`retro` | 前者写入临时目录，后者可能修改项目规则 |

### 按需启用

`research` 做调研并记录结果，`prototype` 验证想法，`code-review` 审查改动，`wizard` 生成配置向导，`writing-for-agents` 编写技能或项目指令。另有上文提到的两个关联技能。

需要完整工单流程时，可以从项目设置开始，依次讨论、写规格、拆工单、实现、审查并起草 PR。个人项目可以先选本地 Markdown。**这些步骤不会自动串联，启用技能也不代表授权提交、发布或操作远端。**

## 来源

预设自带 [Git 规范](../skills-store/pi-preset/git-conventions/SKILL.md)，另收录 [mattpocock/skills @ 558baad](https://github.com/mattpocock/skills/tree/558baad362af1352fb24c7998d758ba15ed8d581/skills) 的 engineering 和 productivity 两组共 27 项。保留上游正文与配套文件，加载适配放在预设侧。未收录 misc 与 in-progress。
