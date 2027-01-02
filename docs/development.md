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
| 扩展、同步、技能、配置 | `npm test` | 预设单元测试 |
| 本地一键验收 | `npm run verify` | 离线上游自检、Node 测试、Pi CLI 冒烟；不包含 Python、真实模型或远程服务 |
| Pi 加载与工具调用 | `npm run test:smoke` | 真实 Pi CLI、临时用户目录、本地模拟服务，无需模型密钥 |
| SSH、策略、Python 依赖 | `npm run test:termius` | uv 隔离环境中的 Termius 单元测试，不等于真实主机验证 |
| 协作提示或工具说明 | [行为评测](../bench/README.md) | 对照实际任务表现，需要可用模型，可能计费 |
| 准备推送 | `./scripts/scan-secrets.sh` | 扫描工作树与完整 Git 历史 |

## 测试放在哪里

`test/` 按功能分组，`npm test` 递归发现 `*.test.ts`。只测一个领域时，例如 `node --experimental-strip-types --test --test-force-exit "test/ui/*.test.ts"`。

| 目录 | 内容 |
| :--- | :--- |
| `config/` | 同步计划、模板、配置写入及备份 |
| `ui/` | 菜单、语言、字体、状态栏与工具渲染 |
| `session/` | 模型继承、缓存和终端会话 |
| `skills/` | 技能命令与关联资料 |
| `security/` | 私有权限、脱敏规则和专用样本 |
| `termius/` | 离线主机索引、策略、审批和交互 |
| `maintenance/` | 评测分析、上游维护和发布脚本 |
| `support/` | 多个领域共用的测试辅助函数，不放测试入口 |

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
| 预设偏好与排版 | [preset-settings.ts](../src/preset-settings.ts) 负责语言和脱敏的安全读写；[preset-text.ts](../src/preset-text.ts) 负责按显示宽度裁剪、折行 |
| 同步目标、预览与写入 | [manifest.ts](../src/manifest.ts) → [plan.ts](../src/plan.ts) → [apply.ts](../src/apply.ts) |
| 模型模板与应用 | [templates/](../templates) · [models-template.ts](../src/models-template.ts) · [models-template-run.ts](../src/models-template-run.ts) |
| 状态栏、工具行、快捷键 | [extensions/](../extensions) 中的 `vibrant-footer.ts`、`compact-tools.ts`、`escape-over-ssh.ts` |
| 会话与缓存 | `inherit-model.ts`、`cache-retention.ts`、`idle-keepwarm.ts`，见[行为说明](extensions.md) |
| 工具输出脱敏 | [secret-redact.ts](../extensions/secret-redact.ts) · [脱敏实现](../src/secret-redact) |
| 开发技能 | [原生发现配置](../package.json) · [技能原文](../skills-store/mattpocock) · [命令引用适配](../extensions/matt-skills.ts) · [关联资料](skills-store.md#关联资料) |
| 离线评测分析 | [用量费率](../bench/usage.mjs) · [分析脚本](../bench/analyze.mjs) · [行为评测方法](../bench/README.md) |
| 浏览器与 SSH | [Chrome 启动器](../scripts/chrome-devtools.mjs) · [Termius 模块索引](termius-design.md#模块索引) |
| npm 插件与资源入口 | [package.json](../package.json) 的 `pi` 字段；[Blackhole 入口](../extensions/blackhole.ts) 仅初始化缺失的全局配置，再直接调用上游 |
| 本地副本及补丁 | [UPSTREAM.json](../vendor/UPSTREAM.json) 只记录 pi-apply-patch、termius-mcp 和 betterleaks-rules |

### 维护时要保留的行为

- **区分同步和覆盖。** 同步只管理选定插件、终端设置、Chrome MCP 等[明确列出的项目](setup.md#同步会改什么)。模型替换走单独确认流程。不要添加个人主题、默认全局推理档位或项目指令。
- **修改包清单后重启。** 扩展直接写磁盘，运行中的 Pi 仍持有启动时读取的清单。旧会话再次保存设置可能恢复已移除的插件。
- **配置不带凭据。** 模板只放占位地址和环境变量引用。私人匹配规则每行一个正则，存入 `~/.config/pi-preset/scan-private-patterns`，也可用 `PI_PRESET_SCAN_PRIVATE` 指定文件。已审核的误报按行哈希记录在[扫描白名单](../scripts/scan-secrets-allow.json)。
- **让提示词可验证。** 跨项目原则与技能正文分开；对照[设计依据](agent-guidance.md)选择评测任务，不用单元测试结果证明模型表现。

## 上游维护

工作流负责发现变化、生成候选和跑测试。仓库专用的 [`preset-upstream`](../.pi/skills/preset-upstream/SKILL.md) 只在手动调用时加载，不进入日常技能索引。默认只读，既不重跑同步，也不代替人合并。

| 何时用 | Pi 命令 |
| :--- | :--- |
| 审查机器人 PR 的差异、风险和本地补丁 | `/skill:preset-upstream`，也可用 `/skill:preset-upstream review 123` 指定 PR |
| 没有 PR，排查是否无变化、被跳过或验证失败 | `/skill:preset-upstream` |
| 单独评估 Termius 上游，不改变审阅游标 | `/skill:preset-upstream termius-mcp` |
| 只检查本地漂移 / 主动查远端 | `/skill:preset-upstream health` / `/skill:preset-upstream watch` |

工作树有未提交改动时只读调查，不自动覆盖。三类来源分开处理：

- [vendor/UPSTREAM.json](../vendor/UPSTREAM.json) 和[技能快照](skills-zh.md#来源)：比对固定提交，逐项确认本地补丁是否仍需要。许可证、主机密钥、授权与网络行为优先审查。
- [package.json](../package.json)：Pi 开发版本和 Chrome MCP 对照 npm 正式版本；主分支领先不等于已经发布。
- [借鉴来源](../scripts/upstream-sources.json)：只跟踪设计线索，不安装、不合并。`bootstrap` 是首次观察的提交，不是已完成的评审；逐项调查后才能将其改为 `reviewed`，记录日期、依据和待办。

```bash
npm run upstream:doctor
npm run upstream:watch
npm run upstream:watch -- --online --source pi
npm run upstream:watch -- --online --json
npm run upstream -- status
npm run upstream -- diff pi-apply-patch
npm run upstream -- check
```

`upstream:doctor` 离线检查本地清单、版本、文档、测试入口及[本地副本指纹](../scripts/upstream-lock.json)。它需要 Git 工作树；指纹用于发现未解释的改动，不验证来源可信度。`upstream:watch` 默认离线；`--online` 只读查询 GitHub 与 npm，可重复指定 `--source`，也支持 `--markdown`。退出码 0 表示检查完整，不表示无更新；1 表示参数或清单问题；2 表示部分来源受限、比较不完整或分叉。标题分类是提示，不是修复结论。

GitHub 的比较结果达到 300 个文件时，巡检会在提交列表完整且无分叉的前提下分段核对，最多拆分四层。报告可能包含后来撤销的文件变更。若仍有截断或分段提交与原范围不符，退出码仍为 2。

[只读巡检](../.github/workflows/upstream-watch.yml)和[合并更新候选](../.github/workflows/upstream-pr.yml)每周一、四 02:23 UTC 分别运行，也可以在 GitHub Actions 里单独手动触发。只有默认分支上的候选任务会写 PR。十项精确锁定的 npm 插件、Chrome DevTools MCP、Matt 技能、原版 Git Apply Patch 和 Betterleaks 规则汇总在一个 PR 中。Termius、Pi 本体和仅供参考的仓库只巡检，单独维护。

### 自动更新 PR

1. 在仓库 **Settings → Actions → General → Workflow permissions** 允许 GitHub Actions 创建 PR，并确认组织策略允许工作流申请 `contents: write` 和 `pull-requests: write`。不需要允许自动合并。首次可在默认分支手动运行「上游更新候选」。
2. `prepare` 从干净检出生成候选差异。npm 核对发布归属、版本、许可和完整性，只更新精确依赖和锁文件，不提交 `node_modules`。Git 源读取固定提交的允许文件，不执行上游安装脚本；本地漂移会中止。跳过的来源和原因列在运行摘要中。无变化不建 PR。
3. `verify` 在独立只读任务中应用差异，执行 `npm ci --ignore-scripts`、`npm run verify` 和 `node bench/footprint.mjs`。只有成功后，`publish` 才在另一个运行器上用同一份差异创建或刷新 `automation/upstream` 的 PR。写权限任务不执行候选代码。未通过时查看 Actions 日志和候选差异文件，不发布未通过的版本。
4. 人工审查 PR。特别留意授权、网络、安装脚本、技能触发条件及本地补丁是否仍有必要。该分支由机器人重新生成，手工修复请另开分支，不要在机器人分支长期叠加改动。合并后用户更新 pi-preset 即可获得整组版本，不需要单独安装这些插件。

在**干净的一次性检出**中可用 `npm run upstream:bundle -- --write` 演练联网生成。这个命令只生成本地修改，不提交、不推送、不建 PR。随后执行 `npm ci --ignore-scripts` 和 `npm run verify`。修改可能跨多个文件，失败时不要采用残缺差异。

### 依赖安全更新

在仓库安全设置中启用 **Dependabot alerts** 和 **Dependabot security updates**。npm 常规升级仍由上游候选处理，不另开版本更新任务。[Dependabot 配置](../.github/dependabot.yml)只为 GitHub Actions 每月检查版本，合并可识别的次版本和补丁更新，主版本单独审查。保留完整提交 SHA，核对版本标签、运行时和权限。

修改根目录 `package.json`、`package-lock.json`、工作流或 Dependabot 配置的 PR 会触发[依赖验证](../.github/workflows/dependency-check.yml)，以只读权限运行与候选相同的安装和回归检查。本仓库机器人发布的 `automation/upstream` 已在发布前验证，跳过重复任务。测试通过不代表所有工作流都已运行，也不代表没有漏洞。

- 人工核对受影响的依赖链、锁文件差异及受管版本是否同步。检查失败或变更原因不明时不合并。独立安全修复优先；若修复依赖新版插件，先审查对应候选。合并后如另一候选涉及同一依赖或锁文件，基于最新默认分支重新生成并验证，不手工拼接锁文件。
- 没有兼容修复时保留告警，结合上游巡检跟踪正式发布，不以存量告警阻断其他修复，不为清零强制跨主版本覆盖。仓库开发锁文件的修复不会更新用户独立安装的 Pi 本体。

### 手动检查与移植

`status` 查看已记录提交之后的变化，`diff` 查看指定组件，`check` 对比本地副本与记录的上游版本，列出本地差异供逐项解释。三者都可能联网；上游仓库缓存于 `~/.cache/pi-preset-upstream`。

**以下命令会修改工作树**，仅在选定更新后执行。也可以只手动移植所需改动。

```bash
npm run upstream -- pull pi-apply-patch --dry-run
# 确认预览、权限、许可证和完整提交号后，才在干净副本执行：
npm run upstream -- pull pi-apply-patch --to <已审查的40位提交号>
```

`pull` 在写入前计算完整合并方案。发生冲突、本地保留/移除的文件需要处理、许可证文件变化，或未授权删除时，退出码为 2，不写入合并结果。逐项批准的删除还需要 `--allow-remove`。磁盘错误不保证多文件回滚，须在隔离副本核对。`import` 要求单独指定一个来源，不用于强行解决冲突。更新 `localChanges`，跳过的改动注明 `Not taken from upstream …`。`node scripts/upstream-doctor.mjs --candidate` 只输出候选摘要；检查本地差异后仅替换已核实的条目，再跑 `npm run verify`。不自动提交。

### 依赖与版本

- 默认包的十个 npm 插件按依赖版本更新，不走 `upstream pull`。同步锁文件和[组件版本表](extensions.md#内置组件)，核对实际发布包的入口、许可证和网络行为。九个扩展直接引用 `node_modules` 路径，`pi-blackhole` 由本地入口导入，不要重复注册。
- 验证默认包加载 `pi-subagents` 的 `council-mode` 和六个提示模板，并按 Matt 技能原始 frontmatter 生成索引。用临时用户目录分别检查 Blackhole 首次初始化和已有配置保留，不用真实搜索验证注册。

- Pi 运行时包使用 `peerDependencies: "*"`，开发依赖固定具体版本。星号不是兼容承诺。升级前查看 Pi 变更记录，尤其是扩展使用的导出和工具接口。
- 提交 `package-lock.json`。Chrome DevTools MCP 版本需与 [manifest.ts](../src/manifest.ts) 一致。
- Termius 更新 Python 依赖时，用 `uv pip compile --universal --python-version 3.9` 解析 `setup.py` 的公开依赖，审查 [constraints.txt](../vendor/termius-mcp/constraints.txt)。两种安装路径共用约束文件。
- 本地修补优先放在 `extensions/patch_<插件名>.ts`，在 `package.json` 的 `pi.extensions` 中显式注册，不直接修改 `node_modules`。若补丁需要包装某个上游入口，用包装器替换原入口，避免注册两次。写清对应上游问题、移除条件并补回归测试。定时任务不会修改这些文件。需要改第三方内部实现而无法用公开接口修补时，改为单独维护，不能假设文件名本身就能替换上游代码。
- Matt Pocock 技能保留上游正文，依赖加载适配放在预设侧。

## 发布版本

`/pi-preset` 标题显示已安装的版本与提交。Git 标签 `vX.Y.Z` 对应包版本；[默认安装](setup.md#更新预设)随默认分支更新，不自动锁定发布标签。

> [!IMPORTANT]
> 以下是维护者操作，不是安装步骤。[发布脚本](../scripts/release.mjs)会创建本地提交和附注标签，不推送，也不创建托管平台的 Release。

1. 核对目标分支、版本号和发布说明，确保工作树干净、标签不存在、锁文件版本一致。
2. 选择 `patch`、`minor`、`major` 或明确版本。例：`npm run release -- patch`。
3. 脚本默认运行 `npm test`，更新 `package.json` 和锁文件，提交 `release: vX.Y.Z` 并打标签。标签说明包含上一标签以来的非合并提交。
4. 核对提交、标签指向、扫描结果和推送目标。确认发布范围后再推送；`git push --follow-tags` 可能同时带上其他可达的附注标签。
