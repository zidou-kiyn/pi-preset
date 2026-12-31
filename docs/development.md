# 开发与验证

[pi-preset](../README.md)　/　[本地调试](#本地调试) · [仓库结构](#仓库结构) · [上游维护](#上游维护) · [发布版本](#发布版本)

在仓库根目录执行以下命令。开发基线是 **Pi 1.12.0**，需要 Node.js 22.19.0 或更高版本、npm 和 Git。Termius 单元测试另需 [uv](https://docs.astral.sh/uv/)。

```bash
npm ci
npm test
```

## 按改动选择检查

| 涉及的改动 | 命令 | 验证范围 |
| :--- | :--- | :--- |
| 扩展、同步、技能、配置 | `npm test` | 预设单元测试和随包维护的 Patty 测试 |
| Pi 加载与工具调用 | `npm run test:smoke` | 真实 Pi CLI、临时用户目录、本地模拟服务，无需模型密钥 |
| SSH、策略、Python 依赖 | `npm run test:termius` | uv 隔离环境中的 Termius 单元测试，不等于真实主机验证 |
| 协作提示或工具说明 | [行为评测](../bench/README.md) | 对照实际任务表现，需要可用模型，可能计费 |
| 准备推送 | `./scripts/scan-secrets.sh` | 扫描工作树与完整 Git 历史 |

## 本地调试

在 POSIX shell 中，从仓库根目录执行以下命令。子 shell 退出后恢复原环境变量；示例用 JSON 序列化路径，支持含空格的目录。

```bash
(
  set -e
  PI_CODING_AGENT_DIR=$(mktemp -d)
  export PI_CODING_AGENT_DIR
  node -e 'console.log(JSON.stringify({ packages: [process.cwd()] }))' \
    > "$PI_CODING_AGENT_DIR/settings.json"
  printf 'Pi agent dir: %s\n' "$PI_CODING_AGENT_DIR"
  pi
)
```

先运行 `/pi-preset health`，检查扩展加载和工具注册。需要验证模型时再配置专用测试凭据。临时用户目录只隔开 Pi 配置，不隔离项目文件、环境变量、网络或本地账号权限。使用完毕后妥善处理临时目录中的会话和配置。

## 仓库结构

| 想修改什么 | 从哪里开始 |
| :--- | :--- |
| 控制面板、语言与环境检查 | [pi-preset.ts](../extensions/pi-preset.ts) · [preset-menu.ts](../src/preset-menu.ts) · [i18n.ts](../src/i18n.ts) · [preset-health.ts](../src/preset-health.ts) |
| 同步目标、预览与写入 | [manifest.ts](../src/manifest.ts) → [plan.ts](../src/plan.ts) → [apply.ts](../src/apply.ts) |
| 模型模板与迁移 | [templates/](../templates) · [models-template.ts](../src/models-template.ts) · [models-template-run.ts](../src/models-template-run.ts) |
| 状态栏、工具行、快捷键 | [extensions/](../extensions) 中的 `vibrant-footer.ts`、`compact-tools.ts`、`escape-over-ssh.ts` |
| 会话与缓存 | `inherit-model.ts`、`cache-retention.ts`、`idle-keepwarm.ts`，见[行为说明](extensions.md) |
| 后台任务和脱敏 | [bg-tasks.ts](../extensions/bg-tasks.ts) · [secret-redact.ts](../extensions/secret-redact.ts) · [脱敏实现](../src/secret-redact) |
| 技能与协作提示 | [技能加载层](../src/skills-store) · [技能原文](../skills-store) · [working-style.ts](../src/working-style.ts) |
| 浏览器与 SSH | [Chrome 启动器](../scripts/chrome-devtools.mjs) · [Termius 模块索引](termius-design.md#模块索引) |
| 上游组件及本地补丁 | [vendor/](../vendor) · [UPSTREAM.json](../vendor/UPSTREAM.json) |

### 维护时要保留的行为

- **区分同步和覆盖。** 同步只管理选定插件、终端设置、Chrome MCP 等[明确列出的项目](setup.md#同步会改什么)。模型替换走单独确认流程。不要添加个人主题、默认全局推理档位或项目指令。
- **修改包清单后重启。** 扩展直接写磁盘，运行中的 Pi 仍持有启动时读取的清单。旧会话再次保存设置可能恢复已移除的插件。
- **配置不带凭据。** 模板只放占位地址和环境变量引用。私人匹配规则每行一个正则，存入 `~/.config/pi-preset/scan-private-patterns`，也可用 `PI_PRESET_SCAN_PRIVATE` 指定文件。已审核的误报按行哈希记录在[扫描白名单](../scripts/scan-secrets-allow.json)。
- **让提示词可验证。** 跨项目原则与技能正文分开；对照[设计依据](agent-guidance.md)选择评测任务，不用单元测试结果证明模型表现。

## 上游维护

随包维护的组件是经过审查的副本，而非自动镜像。这样一次更新即可分发本地修复，代价是需要逐项审查上游变化。在本仓库可用 [`/skill:preset-upstream`](../.pi/skills/preset-upstream/SKILL.md) 检查扩展、MCP 和技能，先看方案再决定是否同步。

```bash
npm run upstream -- status
npm run upstream -- diff pi-patty-bg-tasks
npm run upstream -- check
```

`status` 查看已记录提交之后的变化，`diff` 查看指定组件，`check` 对比本地副本与记录的上游版本。上游仓库缓存于 `~/.cache/pi-preset-upstream`。

**以下命令会修改工作树**，仅在选定更新后执行。也可以只手动移植所需改动。

```bash
npm run upstream -- pull pi-patty-bg-tasks
```

`pull` 支持 `--to REV`，使用 `git merge-file` 逐文件三方合并，可能留下冲突标记，并更新来源记录，不会自动提交。检查差异、解决冲突、更新 `localChanges` 并运行相关测试。跳过的改动注明 `Not taken from upstream …`。

### 依赖与版本

- Pi 运行时包使用 `peerDependencies: "*"`，开发依赖固定具体版本。星号不是兼容承诺。升级前查看 Pi 变更记录，尤其是扩展使用的导出和工具接口。
- 提交 `package-lock.json`。FFF 原生库按平台安装。Chrome DevTools MCP 版本需与 [manifest.ts](../src/manifest.ts) 一致。
- Termius 更新 Python 依赖时，用 `uv pip compile --universal --python-version 3.9` 解析 `setup.py` 的公开依赖，审查 [constraints.txt](../vendor/termius-mcp/constraints.txt)。两种安装路径共用约束文件。
- Matt Pocock 技能保留上游正文，依赖加载适配放在预设侧。`scripts/migrate-vendored.ts` 仅用于历史 0.1 → 0.2 迁移，不适用于[升级至 1.0.0](release-1.0.0.md)。

## 发布版本

`/pi-preset` 标题显示已安装的版本与提交。Git 标签 `vX.Y.Z` 对应包版本；[默认安装](setup.md#更新已安装的-1x)随默认分支更新，不自动锁定发布标签。

> [!IMPORTANT]
> 以下是维护者操作，不是安装步骤。[发布脚本](../scripts/release.mjs)会创建本地提交和附注标签，不推送，也不创建托管平台的 Release。

1. 核对目标分支、版本号和发布说明，确保工作树干净、标签不存在、锁文件版本一致。
2. 选择 `patch`、`minor`、`major` 或明确版本。例：`npm run release -- patch`。
3. 脚本默认运行 `npm test`，更新 `package.json` 和锁文件，提交 `release: vX.Y.Z` 并打标签。标签说明包含上一标签以来的非合并提交。
4. 核对提交、标签指向、扫描结果和推送目标。确认发布范围后再推送；`git push --follow-tags` 可能同时带上其他可达的附注标签。
