# 模型与推理配置

[pi-preset](../README.md)　/　[安装与同步](setup.md) · [推理档位](#推理档位) · [自动压缩](#自动压缩) · [连接排错](#连接排错)

已有可用模型？**保留原配置即可。** [模型模板](../templates/models.json) 提供 3 个服务配置和 9 个聊天模型条目，不包含账号、额度或可用的服务地址。

> [!WARNING]
> 「替换模型配置」会**整体替换** `~/.pi/agent/models.json`，模板之外的服务商和手写字段不会合并。应用前请另存自定义配置；如果只想加一个服务，建议直接编辑原文件。

## 应用模板

1. 在交互界面打开 `/pi-preset` →「替换模型配置」。按服务商填写地址和密钥，密钥输入会遮蔽。留空或跳过会沿用同名服务现有值；没有旧值时保留占位符。
2. 选择默认服务商和模型。[设置模板](../templates/settings.json) 优先列出 `anthropic-proxy / claude-opus-5-6`，请改选**实际可连接**的条目。
3. 检查预览中的文件路径、将移除的服务商、地址、密钥来源和剩余占位符。按 Esc 取消，按 Enter 应用。预览不显示密钥值。
4. 重启 Pi，用 `/model` 查看模型。发送一条不含私有数据的简短消息，确认服务可用。

| 服务商 ID | API 协议 | 模板中的密钥引用 |
| :--- | :--- | :--- |
| `openai-proxy` | `openai-responses` | `$OPENAI_PROXY_API_KEY` |
| `anthropic-proxy` | `anthropic-messages` | `$ANTHROPIC_PROXY_API_KEY` |
| `deepseek-proxy` | `openai-responses` | `$DEEPSEEK_PROXY_API_KEY` |

`$NAME` 表示从启动 Pi 的环境读取变量，优先使用这种方式。**即使设置了密钥，也要替换 `.example.invalid` 地址**。OpenAI 和 DeepSeek 模板地址含 `/v1`，Anthropic 不含；以你的服务商要求为准。

### 两个文件分别怎么改

| 文件 | 变更与恢复 |
| :--- | :--- |
| `models.json` | 有差异时原子替换，权限 `0600`。原文件备份为 `models.json.preset-bak`，不是多版本归档 |
| `settings.json` | 写入 `defaultProvider`、`defaultModel`，补齐缺失的推理档位，清理与旧模板完全一致的预留项。其他偏好保留 |

要回退，请退出 Pi，核对并恢复备份，同时把默认服务商和模型改回有效组合。重复应用相同配置不会重写未变更的文件。

## 推理档位

用 `/thinking` 选择档位，按 <kbd>Ctrl</kbd> + <kbd>S</kbd> 保存。已保存的选择优先。设置按完整的 `服务商/模型 ID` 匹配，模型换 ID 后不会继承旧档位。

| 模型 | 模型 ID | 模板默认值 |
| :--- | :--- | :--- |
| GPT-6.3 Astra | `gpt-6.3-astra` | `medium` |
| GPT-6.2 Sol | `gpt-6.2-sol` | `max` |
| GPT-6.1 Terra | `gpt-6.1-terra` | `max` |
| GPT-6 Luna | `gpt-6-luna` | `max` |
| Claude Fable 5.2 | `claude-fable-5-2` | `medium` |
| Claude Opus 5.6 | `claude-opus-5-6` | `high` |
| Claude Sonnet 5.6 | `claude-sonnet-5-6` | `xhigh` |
| Claude Haiku 5.5 | `claude-haiku-5-5` | `max` |
| DeepSeek V4.1 Flash | `deepseek-flash` | `max` |

- **GPT**：`minimal` 映射为 `low`；Astra、Sol 不提供 `off`，Terra、Luna 将 `off` 映射为 `none`。
- **Claude**：模板中只有 Haiku 可关闭推理。这组模型不发送 `temperature`。
- **DeepSeek**：可选 `low`、`high`、`max`，关闭时发送 `none`。不要假定所有服务都支持 Pi 的通用档位。

## 自动压缩

这里的模板是仓库里的配置样例，不是给模型的提示词。[`templates/models.json`](../templates/models.json) 声明模型的窗口与输出上限；[`templates/settings.json`](../templates/settings.json) 提供默认模型和推理档位。应用后，Pi 读的是用户目录里的同名文件，更新仓库不会直接改写它们。

Blackhole 0.6.2 根据 Pi 声明的窗口计算压缩点。以下是上游 `autoCompactThreshold` 在默认曲线下的结果。Memory 开关不影响曲线，预设不再额外设置固定阈值、比例或预留量。

| 模型 | 声明窗口 | 最大输出 | Blackhole 预计触发 | 占窗口比例 |
| :--- | ---: | ---: | ---: | ---: |
| GPT-6.3 Astra | 872,000 | 128,000 | 407,536 | 46.74% |
| GPT-6.2 Sol、GPT-6.1 Terra | 500,000 | 128,000 | 304,632 | 60.93% |
| GPT-6 Luna | 272,000 | 128,000 | 189,377 | 69.62% |
| Claude Fable 5.2、Opus 5.6、Sonnet 5.6、Haiku 5.5 | 1,000,000 | 128,000 | 418,530 | 41.85% |
| DeepSeek Flash | 1,000,000 | 384,000 | 418,530 | 41.85% |

触发检查发生在工作轮次边界，不是到某个 token 一定立即执行。最大输出也不代表每一轮都有这么多剩余空间。详见[压缩与记忆](extensions.md#压缩与切换模型)。

**从四个 GPT 都为 872k 的模板升级**：如果要保留自定义服务商和字段，只需在个人 `models.json` 的 `providers.openai-proxy.models` 中，按模型 ID 修改 Sol、Terra、Luna 的 `contextWindow`，然后重启。不要改 `cost.tiers[].inputTokensAbove`，那是计价阶梯。

**旧用户**：在默认包中执行 `/pi-preset context`，检查并分别确认旧设置的清理，重启 Pi。它不碰 `models.json`，不改变全局压缩开关，只移除与已知旧版完全相同的模型级预留对象。手动设置的相同值也无法区分，请检查预览。含其他键的对象和自定义值保留。Blackhole 只从精确匹配的旧版配置中去除 `compactAfterRatio: 1`，不自动变更记忆模型；自行配置过其他字段时，检查 `compactAfterTokens`（固定阈值优先）、比例、项目设置和环境变量。

除 Astra 外，上表窗口与 Pi 1.12.0 的 `openai-codex`、`anthropic` 和 `deepseek` 对应条目一致。代理模板为 Astra 保留 872k；Pi 内置 Codex 的 Astra 是 272k。这些值不是对代理上限的探测。`reserveTokens` 仅决定 Pi 自身何时尝试压缩，不占用 token。旧 GPT 模板设置的 232,000 已移除，Pi 原生默认值是 16,384。

## 连接排错

| 现象 | 核对顺序 |
| :--- | :--- |
| 找不到模型或鉴权失败 | 确认 Pi 已重启、地址不是占位符、进程能读到环境变量、服务提供该模型 ID |
| 服务拒绝参数 | 先核对 API 协议，再根据错误调整 `models.json` 中对应的 `compat` 开关。重套模板会覆盖手动修改 |
| 切换推理档位后缓存失效 | 检查服务是否支持会话中途更新推理强度和系统消息；代理也可能重写请求 |
| 状态栏费用与账单不符 | 模板按模型单价、缓存读写和长上下文阶梯估算，不代表订阅或代理实际账单 |

<details>
<summary>兼容性开关与缓存参数</summary>

OpenAI 配置使用 `supportsAdditionalTools`、`supportsToolSearch`、`supportsOpenAIGrammarTools` 和 `supportsExplicitPromptCacheMode`，分别处理追加工具、工具搜索、语法约束工具和显式缓存参数。

OpenAI 和 Anthropic 都启用 `supportsMidConvoSystemMessages` 和 `supportsMidConvoEffort`，尽量避免改写已缓存前缀。Anthropic 另启用 `supportsMidConvoToolChanges`、`supportsEagerToolInputStreaming`。只有服务明确拒绝某项时，才把对应开关改为 `false` 后重试。

Pi 1.12.0 在本项目 Astra 模板下，`PI_CACHE_RETENTION=long` 实测发出 `prompt_cache_options: {"ttl":"30m"}`；旧接口的 `prompt_cache_retention: "24h"` 并不适用于该配置。代理可能改变参数，不能据此承诺命中时间。[OpenAI 的缓存机制](https://developers.openai.com/api/docs/guides/prompt-caching)还区分 30m 和 12h；长档写入更贵，Pi 的 `long` 在这里不是 12h 开关。30m 档命中后，已复用部分的缓存读计费资格从本次读取起至少再延续 30 分钟；不等于强制物理命中。GPT-6 不提供 1h 档，预设不模拟 Claude 保活。缓存复用相同前缀，不会释放上下文空间。

Claude 模板声明短缓存 300 秒、长缓存 3600 秒。DeepSeek 模板没有声明缓存寿命，不参与[空闲刷新](extensions.md#空闲缓存刷新)。实际参数、价格和分段阈值以[模板源码](../templates/models.json)及服务账单为准。

</details>
