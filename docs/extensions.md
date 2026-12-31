# 工具、会话与状态栏

[pi-preset](../README.md)　/　[后台任务](#后台任务) · [历史](#工作区历史) · [状态栏](#读懂状态栏) · [脱敏](#工具输出脱敏) · [组件](#内置组件)

斜杠命令由你在 Pi 里输入。`ffgrep`、`jobs` 等工具由模型调用，不是终端命令。MCP 服务通过 [codemode](mcp.md#工具调用方式) 使用。

## 从问题找到代码

| 目标 | 工具 | 选择方法 |
| :--- | :--- | :--- |
| 找文件 | `fffind` | 按路径模糊匹配或使用 glob，优先考虑常用和最近访问的文件 |
| 找内容 | `ffgrep` | 搜文本或正则；找符号声明时优先用 `definitions_only` |
| 查资料 | `web_search` | 依赖可用的服务与模型，别把私有代码或凭据当作查询词 |
| 改文件 | `edit` · `apply_patch` | 折叠的 `edit` 默认显示前 16 行，按 <kbd>Ctrl</kbd> + <kbd>O</kbd> 查看完整差异 |
| 拆任务 | `todo` | 记录状态、依赖和负责人。预设不额外催办，也没有独立点选提问框 |

## 后台任务

例如，告诉 Pi：「在后台跑完整测试，失败时给我第一个失败用例和日志位置。期间继续检查文档。」

| 需要的反馈 | 使用方式 |
| :--- | :--- |
| 先等结果，太久再转后台 | `bash` 默认等待 120 秒。用 `/bg` 或 <kbd>Ctrl</kbd> + <kbd>Shift</kbd> + <kbd>B</kbd> 提前转后台 |
| 结束时通知一次 | `bash_bg` 或 `bash` 的 `run_in_background: true` |
| 每次发生事件都提醒 | `monitor` 逐行读取标准输出或逐帧读取 WebSocket，适合日志和状态变化 |
| 看进度、搜索日志、等待或停止 | `/bg-list` 查看任务；模型可用 `jobs` 的 `list`、`output`、`search`、`attach`、`kill` |
| 单独调查问题 | `agent_bg` 默认带父会话上下文；`context: "fresh"` 不带父会话摘录，但不隔离文件权限 |

**超时转后台不等于终止。** 前台按 Esc 可取消。结束会话或执行 `/reload` 会终止后台任务。

超过 `expected_seconds` 时，模型会收到耗时、上次输出时间和日志末尾。后续检查按预计时长的 2、4、8 倍递增，至少间隔 30 秒。未指定时默认 300 秒首次检查。`jobs attach` 遇到检查也会返回，任务结束仍会通知。

<details>
<summary>日志、无界面模式和 Windows</summary>

- 命令启动时立即报告进度，约每 250 毫秒检查日志。私有临时目录 `pi-bg-<uid>` 在 POSIX 上权限为 `0700`，日志文件为 `0600`。
- 在 `pi -p` 等无界面进程中，前台命令和 `jobs attach` 保持事件循环活动，避免输入结束时提前退出。
- 命令沿用 Pi 的 shell 选择，项目级 `shellPath` 优先于用户设置。Windows 支持 Git Bash 和 WSL 的参数、标准输入及长命令环境变量传递；停止任务时处理整个进程树。

</details>

## 工作区历史

进行大范围修改前，用 `/checkpoint 重构前` 保存当前状态。改完先用 `/diff` 查看差异。

| 入口 | 作用 |
| :--- | :--- |
| `/undo` · `/redo` | 撤回上一轮已完成的修改，或重新应用。撤回时提示词回到编辑器 |
| `/tree` | 切换会话节点，按提示决定是否同时恢复文件 |
| `/fuck` | 中止当前轮次并回到上次提问前，重新编辑提示词 |
| `/history-status` | 确认历史功能是否可用，排查快照失败 |

> [!WARNING]
> 出现 `snapshot failed` 时，最近的修改可能无法恢复。先保留重要文件再继续。快照不能撤销推送、远端命令或其他外部副作用。

## 读懂状态栏

用 `/vibrant-footer` 切换。下图是字段示意；窄终端会省略服务商、缩短路径或换行。图标缺失见[字体设置](setup.md#字体)。

```text
✧ ~/project · ⎇ main                              provider · π model · ◆ high
▰▱▱▱▱▱ 58k/272k 21% · ↑ 1.2M ↓ 38k · ▤ 93% · ⧗ 47m ♨ 21:43 ×2 · ◈ $0.410
⬡ 12 · ⧉ 2 cm ts · ☑ 1/3 · ▸ 检查测试结果
```

| 字段 | 读法 |
| :--- | :--- |
| `58k/272k 21%` | 当前上下文占用，超过 70% 提醒，超过 90% 警示 |
| `↑` / `↓` | 会话累计输入和输出；输入含缓存命中，不等于当前窗口用量 |
| `▤ 93%` | 最近一轮提示的缓存命中率，低于 50% 提醒，低于 25% 警示 |
| `⧗` / `♨` | 缓存剩余时间、下次刷新时刻和连续刷新次数；达到上限后只显示次数 |
| `◈` / `◷` | 会话费用估算和耗时。订阅可能显示 `sub`，无价格信息时省略费用 |
| `⬡` / `⧉` | 提供命令或工具的扩展包数、已连接的 MCP 服务数。`cm` 和 `ts` 表示 `codemode` 和 `tool_search` 已启用 |
| `☑` / `▸` | 待办进度和当前任务。完成后隐藏，没有其他状态时整行消失 |

设 `PI_PRESET_FOOTER_LABELS=1` 可在空间允许时显示文字标签。额外标记见[技能库](skills-store.md#启用范围)及[远程主机](mcp.md#主机与访问级别)。

## 压缩与切换模型

用 `/context` 估算消息、工具定义和注入内容的占用，`/compact` 主动压缩。自动触发点见[模型配置](models.md#自动压缩)。

| 协议 | 原生压缩结果 | 切换模型时 |
| :--- | :--- | :--- |
| OpenAI Responses | `/responses/compact` 返回不透明窗口 | 只有原服务商和模型可重放，其他模型只能读保留的消息 |
| Anthropic Messages | 支持的模型返回签名块，文本同时写入摘要 | 其他模型可读摘要，不能原样重放签名块 |
| 其他协议或原生请求失败 | 回退到 Pi 的文本压缩 | 使用普通摘要 |

OpenAI 原生压缩后若新模型需要完整历史，用 `/tree` 从压缩前的节点分支，再由新模型处理原始消息。

<details>
<summary>诊断原生压缩为何回退</summary>

查看压缩条目中的 `details.strategy`：`anthropic-native-compact-v1` 或 `openai-native-compact-v*` 表示原生压缩，Pi 自带压缩没有该标记。可在 `~/.pi/agent/extensions/pi-better-compaction/config.json` 中设置 `"debug": true` 查看回退原因。

部分代理注入与 Anthropic 压缩冲突的 `context_management`。扩展对这类拒绝会关闭该次请求的推理后重试，不改变后续轮次档位。参考[兼容修复](https://github.com/lll9p/pi-better-compaction/pull/9)和[切换模型警告](https://github.com/lll9p/pi-better-compaction/pull/10)。

</details>

**新会话** · `/new` 尝试沿用当前服务商、模型和推理强度。模型消失或缺少认证时使用 Pi 默认值。`/resume` 和 `/fork` 恢复目标会话的模型。想恢复原生行为，可在 `pi config` 中取消启用 `inherit-model.ts`。

## 空闲缓存刷新

交互会话空闲时，扩展会在支持的 Anthropic 请求缓存寿命过去约 90% 后，重发同一请求并把 `max_tokens` 设为 `1`。例如 1 小时缓存约在第 54 分钟刷新。刷新记为 `pi-preset-keepwarm` 会话条目，不进入对话。

**刷新会产生额外请求，可能计费。** 不需要时设 `PI_PRESET_KEEPWARM=off`。`/keepwarm` 只切换本会话的刷新次数上限，不是总开关。

- 每段空闲默认最多刷新 7 次，解除上限显示 `∞`。下一次真实请求重置计数。
- 距过期不足 5 秒时跳过；缓存未命中会警告并停止。切换模型、压缩或切换会话节点会暂停，下一条消息重新启用。
- 多账号代理需要稳定的会话路由。若刷新总是落到其他账号，请关闭刷新或检查代理设置。

## 工具输出脱敏

`/secret-redact` 查看替换、规则和设置。`/secret-redact on` 或 `/secret-redact off` 控制总开关；`/secret-redact named on` 额外按变量名匹配，默认关闭以减少误报。配置保存在 `~/.pi/agent/pi-preset/settings.json`。

扩展在结果送给模型前检查工具输出，包括嵌套的 codemode、`structuredContent` 和 `details`。它结合 Betterleaks 规则、敏感环境变量和配置中的已知密钥，在本地替换为带类型和编号的标记，不会向服务商发送候选值做验证。

| 场景 | 标记处理 |
| :--- | :--- |
| 同一进程内，包括 `/reload` | 同一个值沿用同一标记，映射只存内存 |
| `write`、`edit`、`apply_patch` | 写入前还原当前进程的已知值，返回差异时再次脱敏 |
| 旧进程的标记 | 无法还原，首次写入会拒绝；重复写入可能留下字面标记，请先重新读取 |
| Shell 或 MCP 调用 | 拒绝携带本进程发出的标记，不把真实值交给命令 |
| Termius 标记 | 由服务端单独处理，[不可还原](mcp.md#凭据与文件) |

> [!CAUTION]
> 脱敏只减少意外暴露，不覆盖手动输入、未知格式或变换后的内容，也不会清理原始文件。不要把它当作执行不可信代码的安全边界。

## 终端与协作偏好

- **SSH 与 tmux**：在 tmux 内默认将 `PI_TUI_ESC_TIMEOUT` 设为 10 毫秒，显式设置优先。普通 SSH 保留 Pi 的等待时间。扩展还会拆开被合并成 Alt+Esc 的两次 Esc；[tmux 3.8 自身的延迟](https://github.com/tmux/tmux/issues/5777)仍可能存在。
- **协作提示**：`working-style` 提供决策、验证和汇报原则，不授予权限。Git 文案默认跟随预设语言，明确要求优先。可用 `PI_PRESET_WORKING_STYLE=off` 关闭。详见[设计依据](agent-guidance.md)。

## 内置组件

自有扩展在 [extensions/](../extensions)。上游地址、提交、许可和本地改动见 [UPSTREAM.json](../vendor/UPSTREAM.json)。

| 组件 | 版本 | 用途 |
| :--- | :--- | :--- |
| pi-fff | 0.12.1 | 文件与内容检索，原生库由 npm 安装 |
| pi-patty-bg-tasks | 2.0.0 | 后台任务与子代理 |
| rpiv-todo · rpiv-config | 2.16.0 | 任务列表和配置 |
| pi-workspace-history · pi-wtf | 0.5.4 · 0.4.0 | 快照与提示词回退 |
| pi-context-view · pi-better-compaction | 0.11.1 · 0.7.4 | 上下文估算和原生压缩 |
| pi-web-search · pi-apply-patch | 2.0.0 · 0.1.4 | 网页搜索与补丁编辑 |
| betterleaks-rules | 2.0.3 | 本地脱敏规则 |
| termius-mcp | 3.2.0 | SSH 与 SFTP，按需安装 |
