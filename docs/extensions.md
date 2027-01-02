# 工具、会话与状态栏

[pi-preset](../README.md)　/　[工具](#工具选择) · [历史](#工作区历史) · [状态栏](#读懂状态栏) · [脱敏](#工具输出脱敏) · [组件](#内置组件)

斜杠命令由你在 Pi 里输入。下表工具由模型按需调用。MCP 服务通过 [codemode](mcp.md#工具调用方式) 使用。

## 工具选择

| 目标 | 工具 | 选择方法 |
| :--- | :--- | :--- |
| 找文件、搜代码 | `fffind` · `ffgrep` | FFF 分别按路径和内容查找 |
| 澄清具体选择 | `ask_user_question` | TUI 和支持对话框的 RPC 客户端可接收选择题；无界面的打印模式不声明此工具 |
| 追踪任务 | `todo` | 建立待办、依赖和进度；不会启动子代理 |
| 查公开资料 | `web_search` · `fetch_content` | 搜索来源，再读取指定网址 |
| 改文件 | `edit` · `apply_patch` | 两种工具的调用和结果区各默认最多 6 行（含展开提示），错误结果不折叠，按 <kbd>Ctrl</kbd> + <kbd>O</kbd> 查看完整差异 |

在兼容的 GPT 模型上，`apply_patch` 替代 `edit` 和 `write`，不再同时提供三套编辑方式。`compact-tools` 只装饰现有渲染器，不替换工具，不压缩送给模型的工具结果。

## 联网检索

`pi-web-access` 取代 `pi-web-search`。用 `web_search` 查公开资料，`fetch_content` 读网页；要操作登录后的页面、检查 DOM 或网络请求，改用 [Chrome DevTools MCP](mcp.md)。Pi 的 `tool_search` 只发现工具。

在本项目 Astra 模板下，首轮仅声明 `web_enable`，调用后才追加 `web_search`、`fetch_content`、`source_check`、`get_search_content`。启用本身不搜索。不能中途追加工具的模型可能首轮就看到这四项。它能读网页、提取 PDF、检查来源并复用结果；视频理解等还依赖对应模型或服务。不要假定会沿用所有模型的原生联网能力，尤其是 Claude 的托管搜索。

**查询词会发给搜索服务，抓取网址也可能交给第三方。** 不要提交私有代码、内部网址或凭据。默认 `auto` 在普通代理配置下通常先用 Exa（无密钥可走 Exa MCP）；已配置的 SearXNG 或符合条件的 ChatGPT 订阅可能优先，失败时还可能尝试其他服务。

`/pi-preset search` 从 Pi 当前可用的模型中列出能按提供商复用地址的 GPT Responses 候选，优先当前提供商。支持 HTTPS 和明确的本机回环地址；OAuth、Codex 等需要其他认证流程的路由交给上游处理。找不到候选或选择跳过则不修改配置。**选定后默认搜索跨项目生效，不会跟随主模型切换。**

可选择直接预览，或确认用一个固定的 RFC 9110 公开问题实测一次，不带项目和聊天记录。只有收到完成的搜索调用与有效回答才判定通过。测试失败不会写入；成功后仍需单独确认保存。直接预览不验证服务端能力。已有自定义配置时只提示手动合并。

若信任模板中的 `openai-proxy` 且已确认它支持 Responses API 的托管 `web_search`，可自行把以下字段合入 `~/.pi/agent/web-search.json`。普通同步不会写入搜索路由。显式指定 `openai` 不自动换其他搜索服务；能对话不代表能搜索，费用也可能另计。

```json
{
  "provider": "openai",
  "openaiSearchProviders": ["openai-proxy"],
  "openaiUseProviderBaseUrl": true,
  "openaiSearchModel": "gpt-6-luna"
}
```

本版托管搜索可以指定模型，但没有独立的搜索推理档位字段。搜索摘要的模型设置与托管搜索本身不同。已有 `openaiResponsesUrl` 时该地址优先。要复用 Pi 的服务地址，请先核对并移除该覆盖项，再重新加载。

## 子代理与提示模板

默认包通过 `pi-subagents` 提供 `council-mode` 技能和六个提示模板：`/council`、`/gather-context-and-clarify`、`/parallel-cleanup`、`/parallel-research`、`/parallel-review`、`/review-loop`。子代理会另发模型请求，可能增加费用。这些资源不属于[Matt Pocock 技能](skills-zh.md)。

这是上游的委派机制，不是旧 `agent_bg`。可以用 `subagent_agents` 查角色，用 `subagent` 发起任务。默认后台运行，`async: false` 等待结果；`fresh` 使用新的任务上下文，`fork` 携带对话。不要假设推理档位必定跟随主会话，例如该版 `scout` 设置 `low`，`worker` 设置 `high`。默认包不要求每次任务都委派。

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
⬡ 12 · ⧉ 2 cm ts
```

| 字段 | 读法 |
| :--- | :--- |
| `58k/272k 21%` | 当前上下文占用，超过 70% 提醒，超过 90% 警示 |
| `↑` / `↓` | 会话累计输入和输出；输入含缓存命中，不等于当前窗口用量 |
| `▤ 93%` | 最近一轮提示的缓存命中率，低于 50% 提醒，低于 25% 警示 |
| `⧗` / `♨` | 缓存剩余时间、下次刷新时刻和连续刷新次数；达到上限后只显示次数 |
| `◈` / `◷` | 会话费用估算和耗时。订阅可能显示 `sub`，无价格信息时省略费用 |
| `⬡` / `⧉` | 提供命令或工具的扩展包数、已连接的 MCP 服务数。`cm` 和 `ts` 表示 `codemode` 和 `tool_search` 已启用 |

设 `PI_PRESET_FOOTER_LABELS=1` 可在空间允许时显示文字标签。额外标记见[远程主机](mcp.md#主机与访问级别)。

## 压缩与切换模型

用 `/context` 估算消息、工具定义和注入内容的占用，`/compact` 主动压缩。自动触发点见[模型配置](models.md#自动压缩)。

默认包使用 `pi-blackhole`，不再使用 `pi-better-compaction`。默认引擎接管 `/compact`、自动压缩和溢出恢复，用算法提取摘要，不为这一步单独调用模型。摘要和记忆都为空时，回退到 Pi 用当前模型生成摘要，可能计费。想让 Pi 处理常规压缩，可设置 `"compactionEngine": "pi-default"`；仍可用 `/blackhole` 显式压缩。

**后台记忆与压缩是两个开关。** [加载入口](../extensions/blackhole.ts) 仅在全局文件 `~/.pi/agent/pi-blackhole/pi-blackhole-config.json` 不存在时写入 `{"memory":false}`，不覆盖已有文件。上游按全局文件 → 项目 `.pi/pi-blackhole-config.json` → 环境变量 `PI_BLACKHOLE_MEMORY` → 会话设置的顺序覆盖。可用 `/blackhole-memory` 查看状态。

Memory 开启时，Blackhole 在压缩时将已完成且保留的观察和归纳写进摘要。它能带回决策理由或限制，但不能补齐没被记录的内容，也不是新会话自动继承整个旧会话。用 `/blackhole-memory` 检查是否产生了记录，必要时用 `recall` 找回原文。

`/pi-preset memory` 优先推荐当前提供商内的组合，不要求使用模板中的提供商名称。Luna 可配 Sol、Terra，或单独使用；只有 Sol 也可使用；Claude 可配 Haiku 与 Sonnet。没有匹配组合时可手动为三个角色选模型，或跳过。仅检测本地注册和认证状态，不自动向模型发起付费验证。保存的组合不随主模型切换，项目配置和环境变量仍可覆盖。

例如，同时提供 Luna 和 Sol 时：

| 阶段 | 模型 | thinking | 用途 |
| :--- | :--- | :--- | :--- |
| Observer | gpt-6-luna | medium | 高频提取事实、决策、限制 |
| Reflector | gpt-6.2-sol | medium | 归纳多条记录，处理相互冲突的结论 |
| Dropper | gpt-6-luna | low | 筛除低价值记录 |

Blackhole 0.6.2 优先看实际候选模型的 `thinking`，其次是阶段配置、基础模型配置，最后默认 `low`，不自动复用 Pi 主对话的推理档位。本方案设 `sessionFallback: false`。全局配置是旧版 Luna/Terra 组合时可确认迁移；自行定制过的组合请手动合并。不要把[编程任务成本与得分](https://cursor.com/cursorbench)当作记忆准确率测试。

启用记忆会在后台发送会话内容给模型，消耗额外 token，可能计费。工作模型不可用时按上游配置尝试备用模型和基础模型，默认不会借用当前会话模型，除非开启 `sessionFallback`。压缩可能遗漏细节；切换模型前可记录关键决策、文件和未完成验证，必要时用 `/tree` 回到压缩前。

**新会话** · `/new` 尝试沿用当前服务商、模型和推理强度。模型消失或缺少认证时使用 Pi 默认值。`/resume` 和 `/fork` 恢复目标会话的模型。想恢复原生行为，可在 `pi config` 中取消启用 `inherit-model.ts`。

## 空闲缓存刷新

交互会话空闲时，扩展会在支持的 Anthropic 请求缓存寿命过去约 90% 后，重发同一请求并把 `max_tokens` 设为 `1`。例如 1 小时缓存约在第 54 分钟刷新。刷新记为 `pi-preset-keepwarm` 会话条目，不进入对话。

**刷新会产生额外请求，可能计费。** 不需要时设 `PI_PRESET_KEEPWARM=off`。`/keepwarm` 只切换本会话的刷新次数上限，不是总开关。

- 每段空闲默认最多刷新 3 次，解除上限显示 `∞`。下一次真实请求重置计数。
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

## 终端按键

- **SSH 与 tmux**：在 tmux 内默认将 `PI_TUI_ESC_TIMEOUT` 设为 10 毫秒，显式设置优先。普通 SSH 保留 Pi 的等待时间。扩展还会拆开被合并成 Alt+Esc 的两次 Esc；[tmux 3.8 自身的延迟](https://github.com/tmux/tmux/issues/5777)仍可能存在。

## 内置组件

本地扩展见 [extensions/](../extensions)。默认包从 [package.json](../package.json) 固定的 npm 依赖加载以下十个插件，无需单独安装：

| 组件 | 版本 | 用途 |
| :--- | :--- | :--- |
| pi-workspace-history · pi-wtf | 0.5.4 · 0.4.0 | 快照与提示词回退 |
| @ff-labs/pi-fff | 0.12.1 | 文件与内容搜索 |
| @juicesharp/rpiv-ask-user-question | 2.16.0 | Ask 交互提问 |
| @juicesharp/rpiv-todo | 2.16.0 | Todo 任务跟踪 |
| pi-better-render | 0.6.1 | 终端流式 Markdown、代码、表格与公式渲染；`/better-render` 检查支持情况 |
| pi-subagents | 0.91.0 | 子代理、技能与提示模板 |
| pi-web-access | 0.49.0 | 联网检索与抓取 |
| pi-blackhole | 0.6.2 | 压缩与可选记忆 |
| pi-context-view | 0.11.1 | 上下文估算 |

以下三项保留本地副本，来源、提交、许可和本地改动见 [UPSTREAM.json](../vendor/UPSTREAM.json)。

| 组件 | 版本 | 用途 |
| :--- | :--- | :--- |
| pi-apply-patch | 0.1.4 | [原作者主线](https://github.com/code-yeongyu/pi-apply-patch/tree/b3443c9611b2e279268a9ee16b4115b216ba1036)，非 npm 同名包；所选文件与上游一致 |
| betterleaks-rules | 2.0.3 | 本地脱敏规则 |
| termius-mcp | 1.0.0 | 基于上游 3.2.0（BSD-3-Clause）的定制分支，保留逐主机授权、密钥校验和凭据防护，按需吸收上游变更 |
