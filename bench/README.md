# 行为评测

[pi-preset](../README.md)　/　[开发与验证](../docs/development.md) · [指令设计](../docs/agent-guidance.md) · [历史报告](reports/)

将同一任务放进新的测试工作区，对比不同配置下的行为。**先看任务是否完成、有没有越界修改，再看盲评。** 如果只想确认 Pi 能否加载预设，先在仓库根目录运行 `npm run test:smoke`，不需要真实模型。

## 运行前

> [!WARNING]
> 正式评测会调用真实模型，可能产生费用。`setup.mjs` 会重建 `bench/agents/` 下的测试配置，复制可用的 `auth.json`、`models.json`，并为预设组复制 MCP 和部分预设设置、链接已安装的 Git 包目录。临时工作区不是权限沙盒。

- 从**仓库根目录**运行，准备好 `pi` 和 Git。Jinja 任务还需要 uv 和固定版本的 Jinja 源码。
- 默认使用 `PI_CODING_AGENT_DIR` 或 `~/.pi/agent`。建议指定只含测试凭据的用户目录，避免带入私有 MCP 服务。
- 历史脚本默认模型是 `anthropic-proxy/claude-opus-5-5`，**不在 1.0.0 模板中**。运行前核对 [run.mjs](run.mjs) 和 [interactive.mjs](interactive.mjs) 的 `MODEL`、[setup.mjs](setup.mjs) 的默认模型及评审模型。换模型时也要核对[共用费用估算](usage.mjs)中的历史费率，估算不是实际账单。
- `agents/`、`.cache/`、`work/`、`results/` 不纳入 Git。结果仍可能包含敏感内容，分享前先审查。

## 逐项审计上下文

见[上下文清单](reports/context.md)。与 `footprint.mjs` 的通用 Chat Completions 快速检查不同，下面按仓库 Astra 模板走真实 Pi CLI → 本机模拟 Responses 服务，包含 `additional_tools` 和语法工具。只用模拟凭据和 MCP，不消费模型额度。需要项目依赖与支持直接加载 `.ts` 的 Node（本次 24.16.0）。`uv` 首次使用会下载分词器和词表。

```bash
# 原文：每行一个配置，含系统消息、工具声明、技能展开及模拟用户输入。路径已归一化。
node bench/context.mjs

# 估算：同时测系统文本、紧凑工具 JSON 和技能命令增量。
set -o pipefail
node bench/context.mjs | uv run --no-project --with tiktoken==0.14.0 python bench/context-tokens.py
```

`system + tools = total` 统计系统文本和工具声明（`web:enabled` 是只启用、不搜索后的第二次请求，含增量更新；`full:rpc` 与 `full:rpc-both` 测有交互界面的 RPC）；`user`、`results` 是独立的消息与工具返回，未计入 `total`。`declarations` 和 `index` 是已计入的子项，不能再相加。`skills` 的 `command` 是相对同一用户输入的增量（含按需关联资料）。不要把本地估算当成服务端计费或缓存命中率。

## 配置质量对照

[真实结果与复查](reports/quality-profiles.md)。`node bench/quality.mjs` 默认只展示计划。下列 `--live` **会消耗真实模型额度**；不含在 `npm test` 或 `npm run verify` 中。

```sh
node bench/quality.mjs --live --model openai-proxy/gpt-6.3-astra --thinking high --reps 1
node bench/quality.mjs --grade /tmp/pi-quality-实际目录
```

Linux，需要 `bwrap`、Node、npm 和已安装的项目依赖。只支持本地 `models.json` 中无额外头的 OpenAI Responses 配置（固定密钥或 `$变量名`）。父进程只向选定服务转发当前模型的请求；子进程使用一次性本地入口。生成时可联网，别将它当作恶意代码沙盒；不挂载个人 HOME 或隐藏测试。评分在禁用网络的只读工作区另跑。`--grade` 不需要模型或密钥，使用和生成时相同的 `--profiles`、`--tasks` 和 `--reps`。工作副本保留在运行时打印的临时目录中；输出 JSON 行，含工具数、用量、耗时和各套测试结果。失败或缺少测试时退出非零。

可选 `--tasks multi,feature`、`--profiles native,preset`、`--reps 1` 到 `5`。任务和重复轮次交替反转执行顺序。每次生成有请求数、请求体大小和时间限制，遇到模型失败停止，不自动用其他服务重跑。

## 选一组对照

[分步执行的小型真实试验](reports/stage-pilot.md) 记录了相同需求下的实现、文档和用量差异。该历史试验使用的分步框架已撤下。

只看初始开销：`node bench/footprint.mjs` 比较原生 Pi 与工作区预设。可追加已经审查的本地包目录，逐个及组合测量。使用临时 HOME、关闭 MCP、回环模拟模型。**会执行所给包的代码，不是安全沙盒**，审查陌生包应另用网络和文件隔离。输出为首轮请求中工具数与 UTF-16 字符数，不是 token、质量或订阅费用。当前包的测量结果见[上下文清单](reports/context.md)。

| 配置 | 加载内容 | 适合回答的问题 |
| :--- | :--- | :--- |
| `pure` | 不加载包的 Pi | 原生行为是什么？ |
| `old` | 用户目录中已安装的 Git 版本 | 已安装版本与当前工作树有何差异？ |
| `new` | 当前工作树作为本地包 | 当前改动表现如何？ |

`old` 是本机已安装副本，不代表某个固定版本。记录实际提交、模型、推理档位和工具集合，避免将配置差异归因于提示词。

## 最小对照实验

确认模型可用后，先跑一个不依赖 Jinja 的任务。下例两组各运行两次，评审按相同任务与重复编号配对，交换顺序再评一次。

```bash
node bench/setup.mjs --no-jinja
node bench/run.mjs --configs pure,new --tasks recommendation --reps 2
node bench/judge.mjs --pairs pure:new --tasks recommendation --reps 2
node bench/analyze.mjs > bench/results/summary.md
```

如果评审使用其他模型，在 `judge.mjs` 命令末尾追加 `--model provider/id`。评审需要两侧结果，不能只跑一组。相同任务、配置和编号会复用文件名；重跑前先保存旧结果，或用 `--rep-offset` 区分批次。

## 扩大覆盖范围

[任务定义](tasks.mjs) 包含夹具、覆盖文件或初始化逻辑、提示词和客观检查。当前有 14 项任务。`recommendation` 检查建议，`prose` 检查文案，`index-safety` 检查暂存区保护。完整评测先运行不带 `--no-jinja` 的 `node bench/setup.mjs`。

| 脚本或目录 | 用途 |
| :--- | :--- |
| [fixture/](fixture/) | Node 账本示例、模拟密钥、预置故障和隐藏测试；Jinja 使用固定提交 |
| [run.mjs](run.mjs) | 逐项运行 `pi --mode json -p`，收集工具、轮次、用量、耗时、费用估算和客观检查结果 |
| [judge.mjs](judge.mjs) | 无工具双向盲评，默认写入 `results/judge2.json` |
| [judge-docs.mjs](judge-docs.mjs) | 单独评估 `explore` 写到磁盘的入门文档 |
| [interactive.mjs](interactive.mjs) | 用真实 RPC 会话和脚本化用户测试追问、文本回复与斜杠命令 |
| [analyze.mjs](analyze.mjs) | 汇总行为计数、按任务统计和评审结果 |

交互示例：`node bench/interactive.mjs --task undo --configs new`。另有 `ambiguous` 场景。脚本仍兼容旧版提问对话框，不代表 1.0.0 提供该入口。

## 解读结果

检查 `results/<task>-<config>-<rep>` 对应的事件流、结果 JSON 和错误日志。先排除模型连接或运行失败，再比较正确性、无关修改、敏感信息、工具使用和时间费用。最后读盲评理由，留意顺序互换后结论是否一致。

每组两次通常不足以区分小幅变化和模型自身波动。状态栏、原生压缩和真实 Termius 连接不在这套评测的覆盖范围内。

## 历史报告

以下编号代表评测轮次，不是预设版本。各报告保留当时的环境、数据和结论，不能当作 1.0.0 的结果。

| 轮次 | 报告 |
| :--- | :--- |
| v1 | [原生 Pi 与预设对照](reports/2026-10-31-v1-pure-vs-preset.md) |
| v2 | [0.4 版本评测](reports/2026-10-31-v2-preset-0.4.md) · [结果摘要](reports/2026-10-31-v2-summary.md) |
| v3 | [GPT 评审摘要](reports/2026-11-01-v3-gpt-judge-summary.md) · [第二评审与交互测试](reports/2026-11-01-v3-second-judge-and-interactive.md) |
