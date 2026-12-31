# 管理技能库

[pi-preset](../README.md)　/　[开发技能速查](skills-zh.md) · [启用范围](#启用范围) · [安装与导入](#安装与导入)

**启用**决定技能在哪里可用，**调用**才是让模型按这套方法工作。输入 `/skills` 搜索已安装的技能，查看 `SKILL.md`、切换范围或关闭。选择分组标题可以批量操作。

## 默认有哪些技能

| 类别 | 数量 | 可用方式 |
| :--- | ---: | :--- |
| 模型可发现 | 5 | `git-conventions`、`diagnosing-bugs`、`tdd`、`codebase-design`、`pr`，模型按任务判断是否使用 |
| 仅用户调用 | 16 | 默认提供斜杠命令，例如 `/skill:grill-me`；不放入系统提示供模型自动选择 |
| 其他内置技能 | 7 | 需要时在菜单中启用；部分也会作为关联资料读取 |

默认值只应用一次，手动关闭后不会在每次启动时重开。标注 `disable-model-invocation: true` 的技能不会因改成全局启用而变为自动匹配项。

## 启用范围

以下命令在 Pi 内分别输入。例如，想临时试用审查技能，可先启用，再输入 `/skill:code-review` 并说明审查范围。

```text
/skills list
/skills enable code-review session
/skills off code-review
```

| 范围 | 有效期 | 保存位置（相对 `~/.pi/agent/pi-preset/`） |
| :--- | :--- | :--- |
| `session` | 当前 Pi 进程，`/new` 后仍有效，退出清除 | `skills-session-<pid>.json` |
| `project` | 从当前目录启动的会话，不向项目写文件 | `skills-state.json`，按目录记录 |
| `always` | 所有会话 | `skills-state.json` |

菜单修改后空闲时会重新加载；若正在执行任务，结束后再用 `/reload`。状态栏 `⬢ n` 只统计会话级技能，星号表示有变更等待加载。**重新加载会结束后台任务。**

## 安装与导入

| 来源 | 位置 | 更新方式 |
| :--- | :--- | :--- |
| 内置 | `skills-store/<group>/<name>/` | 随预设更新 |
| 本地安装、导入或创建 | `~/.pi/agent/pi-preset/skills/<name>/` | 菜单手动检查和安装更新 |

**同名时本地版本优先。** 内置组先显示，之后是按来源仓库分组的技能和 `local`。机器专用流程即使没有地址也可能泄露环境信息，请保存在私有仓库中。

1. 输入 `/skills install <source>`。来源可为 `owner/repo`、`owner/repo@skill`、GitHub 子目录链接、Git URL 或本地目录。
2. 仓库会浅克隆到临时目录。多项候选时选择需要的技能，检查说明和脚本后再启用。安装只复制目录，不代表信任其中的操作。
3. 安装记录 `.pi-preset-source.json` 保存来源、路径和提交。检查更新时用 `git ls-remote` 对比，不在启动时自动检查。

首次打开菜单时，如 `~/.pi/agent/skills` 或 `~/.agents/skills` 有技能，可以选择导入。原件移至 `~/.pi/agent/pi-preset/skills-import-backup/<stamp>/`。拒绝后不会反复提示，仍可从菜单导入。

## 模型可以管理什么

`skills` 工具支持 `list` 列表、`enable` 启用、`install` 安装和 `create` 校验并写入本地技能。工具启用默认选 `session`，不会降低已有范围；安装必须逐项获得用户确认。工具本身不能重载 Pi，变更后按需运行 `/reload`。

<details>
<summary>加载机制与源码</summary>

[入口](../extensions/skills-store.ts) 只通过 `resources_discover` 暴露启用项，`package.json` 中的 `pi.skills` 保持为空。目录与校验、范围、安装和导入分别由 [catalog.ts](../src/skills-store/catalog.ts)、[state.ts](../src/skills-store/state.ts)、[install.ts](../src/skills-store/install.ts) 和 [import.ts](../src/skills-store/import.ts) 负责。

上游要求调用 Skill 工具时，按步骤读取同级技能的 `SKILL.md`。[关联资料加载器](../src/skills-store/use.ts) 为 `grill-me` 提供 `grilling`；为 `grill-with-docs`、`wayfinder`、`triage`、`improve-codebase-architecture` 同时提供 `grilling` 和 `domain-modeling`。这不会改变启用范围，本地替代品也不会被注入内置指令。

</details>
