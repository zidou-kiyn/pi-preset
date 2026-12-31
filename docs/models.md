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
| `settings.json` | 写入 `defaultProvider`、`defaultModel`，补齐缺失的推理档位和压缩预留值。其他偏好保留 |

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

推理和可见回答共享输出预算。模板用 `compaction.modelOverrides` 为每个模型留出回答和安全余量，不改变全局自动压缩开关。

| 模型组 | 上下文窗口 | 最大输出 | `reserveTokens` | 预计触发点 |
| :--- | ---: | ---: | ---: | ---: |
| GPT | 872k | 128k | 232,000 | 640k |
| Claude | 1M | 128k | 250,000 | 750k |
| DeepSeek | 1M | 384k | 470,000 | 530k |

触发点为窗口减去预留量。例如 GPT 在约 640k 输入时触发。一次大工具结果可能直接越过阈值，服务端也可能限制输出。压缩后切换模型前先看[原生压缩的限制](extensions.md#压缩与切换模型)。

模型级设置优先于全局设置。自定义预留量和 `keepRecentTokens` 会保留；只有与[旧默认对象](../src/models-template.ts)完全一致的条目会迁移。例如 GPT 的 `180000` 改为 `232000`，DeepSeek Flash 的 `500000` 改为 `470000`，退役 ID 的旧默认项会被移除。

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

Claude 模板声明短缓存 300 秒、长缓存 3600 秒。DeepSeek 模板没有声明缓存寿命，不参与[空闲刷新](extensions.md#空闲缓存刷新)。实际参数、价格和分段阈值以[模板源码](../templates/models.json)及服务账单为准。

</details>
