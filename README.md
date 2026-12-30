# pi-preset

面向 [Pi](https://pi.dev) 的集成开发环境。保留 Pi 原生会话、模型选择和工具调用机制，一次安装代码检索、后台任务、工作区历史和开发技能。浏览器与 SSH 按需使用。

> **从 0.x 升级：** 1.0.0 从新的 Git 历史开始，不要合并两套历史。先在仓库外备份旧安装中自行修改的文件和个人配置，再执行 `pi remove git:github.com/zidou-kiyn/pi-preset` 并按下文重装。移除会删除受管的插件副本。开发者请保留旧工作区，另行克隆。详见[迁移说明](docs/release-1.0.0.md)。

[安装与同步](#安装与同步) · [模型与推理](#模型与推理) · [功能索引](#功能索引) · [配置选项](#配置选项) · [开发与验证](#开发与验证)

## 安装与同步

在已安装 pi 的环境中执行：

```bash
pi install git:github.com/zidou-kiyn/pi-preset
```

重启 pi，输入 `/pi-preset` 打开控制面板。

1. **同步预设**：检查软件包、终端设置和 Chrome DevTools MCP 配置。确认差异后写入，随后重启 pi。
2. **替换模型配置**（可选）：使用模板覆盖 `models.json`，并选择默认模型。原文件备份为 `models.json.preset-bak`。已有可用配置时可跳过。

> 模板仅含服务地址和密钥占位符，不提供模型访问权限。同步预设不会自动替换模型配置。字体配置会向当前模型发送操作请求，并非直接安装字体。

更新已安装的预设后，重启 pi 或执行 `/reload`：

```bash
pi update git:github.com/zidou-kiyn/pi-preset
```

执行 `/pi-preset health` 检查本地依赖和工具注册。详见 [安装指南](docs/setup.md) 和 [模型配置](docs/models.md)。

## 模型与推理

预设包含 9 个模型。通过 pi 原生 `/thinking` 选择推理档位，实际可用档位取决于模型与服务端支持。

| 模型 | 默认推理强度 |
|---|---|
| GPT-6.3 Astra | `medium` |
| Claude Sonnet 5.6 | `xhigh` |
| Claude Opus 5.6 | `high` |
| Claude Fable 5.2 | `medium` |
| GPT-6.2 Sol、GPT-6.1 Terra、GPT-6 Luna | `max` |
| Claude Haiku 5.5、DeepSeek V4.1 Flash | `max` |

## 功能索引

| 功能 | 入口 | 说明 |
|---|---|---|
| 代码检索 | `fffind`、`ffgrep` | 搜索文件、文本和符号定义 |
| 任务管理 | `todo` | 跟踪进度、负责人和任务依赖；需要决策时直接在对话中按编号回复 |
| 后台任务 | `bash`、`bash_bg`、`jobs`、`monitor`、`agent_bg` | 前台命令默认 120 秒转后台，支持检查进度、事件监控和独立上下文子代理 |
| 变更管理 | `/undo`、`/redo`、`/diff`、`/checkpoint` | 查看差异，按会话轮次恢复文件 |
| 上下文 | `/context`、`/compact`、`/keepwarm` | 分析上下文占用、压缩会话、管理缓存刷新 |
| 技能库 | [`/skills`](docs/skills-store.md) | 按任务、会话或项目加载技能 |
| 浏览器 | [`/mcp`](docs/mcp.md) | 通过 Chrome DevTools 检查页面、网络请求和性能 |
| SSH | [`/termius`](docs/mcp.md) | 管理主机、连接线路、访问权限和操作记录 |
| 终端界面 | [`/vibrant-footer`](docs/extensions.md) | 显示模型、上下文、费用、缓存和 MCP 状态 |

### 技能与工具权限

**技能管理**：内置 `git-conventions` 和 [Matt Pocock 的 27 个技能](docs/skills-zh.md)。默认让模型按需选择 Git、排错、TDD、模块设计和 PR 写作。使用 `/skill:grill-me` 讨论方案，或用 `/skill:grill-with-docs` 同步维护术语和架构决策。技能不是操作授权。

**本机权限**：Pi 和扩展以当前账号运行。项目信任提示、工具输出脱敏与文件快照不能隔离恶意代码，也不能撤销推送或远端操作。对不可信项目请使用单独的低权限环境；不要向不可信模型服务发送代码或凭据。

**远程访问**：首次使用 SSH 时，通过 `/termius` 安装本地服务并登录。凭据由本地服务管理。请核对主机指纹、访问级别和操作范围，勿将密钥直接写入对话。

## 配置选项

执行 `/pi-preset language zh`、`en` 或 `auto`（默认跟随系统）。预设界面和默认 Git 文案使用所选语言，日常对话跟随用户，明确指定的文案语言优先。此设置不改变 Pi 原生界面和第三方扩展的语言。

<details>
<summary>环境变量与默认值</summary>

| 变量 | 默认值 | 用途 |
|---|---|---|
| `PI_PRESET_LANG` | 系统语言 | 指定 `zh` 或 `en`，优先于菜单设置 |
| `PI_CACHE_RETENTION` | `long` | 请求较长的提示缓存保留时间 |
| `PI_PRESET_KEEPWARM` | 开启 | 空闲时刷新缓存；设为 `off` 停用 |
| `PI_PRESET_KEEPWARM_MAX_IDLE` | 不限 | 设置最长空闲时间，例如 `3h` |
| `PI_PRESET_KEEPWARM_MAX_WARMS` | `7` | 连续空闲期间的刷新次数上限 |
| `PI_PRESET_BG_CHECK` | 300 秒 | 未指定预计时长时的首次进度检查 |
| `PI_PRESET_EDIT_LINES` | `16` | 折叠状态下显示的编辑行数 |
| `PI_PRESET_FOOTER_LABELS` | 关闭 | 设为 `1` 显示状态栏文字标签 |
| `PI_PRESET_WORKING_STYLE` | 开启 | `off` 关闭协作、推荐、表达和 Git 文案语言提示 |

</details>

## 开发与验证

```bash
npm ci
npm test
npm run test:termius  # 需要 uv
```

在本仓库中执行 `/skill:preset-upstream` 可检查上游变更，确认后再同步。版本管理、调试方法和仓库结构见 [开发指南](docs/development.md)。

设计资料：[编程助手指令与模型分工](docs/agent-guidance.md)。

## 许可证

本项目采用 MIT 许可证。第三方组件保留各自的许可证，见[组件来源](vendor/UPSTREAM.json)及 [Matt Pocock 技能许可](skills-store/mattpocock/LICENSE)。
