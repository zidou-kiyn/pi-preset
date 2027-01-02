# 技能加载与迁移

[pi-preset](../README.md)　/　[开发技能速查](skills-zh.md) · [沿用个人技能](#沿用个人技能)

默认包通过 [package.json](../package.json) 的 `pi.skills` 声明技能目录。Pi 原生提供 `/skill:名称` 命令。输入 `/skill:` 查看候选，例如：

```text
/skill:code-review 检查当前改动是否改变了公开接口，只报告问题。
```

Pi 按每份 `SKILL.md` 文件开头的元数据（frontmatter）决定是否向模型列出技能。当前 27 项中，11 项可自动发现，16 项仅供手动调用；全部都能用命令指定。数量和发现设置可能随上游快照更新。

## 更新来源

当前版本使用 Matt 仓库中 engineering 和 productivity 的固定快照，保留正文和配套资料。维护者检查更新后随预设发布，不会在每次启动时下载或执行新指令。`node scripts/upstream-watch.mjs --online --source mattpocock` 只检查差异。

若已独立安装 `git:github.com/mattpocock/skills`，请在 `pi config` 中检查并停用重复的技能来源。仅停用 `extensions/matt-skills.ts` 不会移除包内技能。

## 沿用个人技能

升级不会删除旧目录 `~/.pi/agent/pi-preset/skills/` 下的个人文件，也不会按旧启用记录加载它们。先检查来源和脚本，再任选一种方式：

- 临时使用：在终端运行 `pi --skill ~/.pi/agent/pi-preset/skills/名称/SKILL.md`，把“名称”换成实际目录名。
- 长期使用：将所需的完整技能目录复制到个人路径 `~/.pi/agent/skills/` 或项目路径 `.pi/skills/`，保留配套文件。也可以在 Pi 的 `settings.json` 中通过 `skills` 数组指定路径。

重新启动 Pi，输入 `/skill:` 核对命令。遇到重名时检查个人、项目和 `~/.agents/skills/` 等来源，避免重复加载。

## 关联资料

[matt-skills.ts](../extensions/matt-skills.ts) 只在调用相应的内置命令时适配上游的 `Skill tool` 引用。例如，`grill-me` 会用到 `grilling`。已提供的资料不必重复读取；其他引用按步骤读取同级目录的 `../<名称>/SKILL.md`。
