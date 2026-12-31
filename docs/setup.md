# 安装与同步

[pi-preset](../README.md)　/　[1.0.0 迁移](release-1.0.0.md) · [模型配置](models.md) · [环境变量](#环境变量) · [常见问题](#常见问题)

第一次用，完成安装和同步即可。已有 0.x 工作区请先看[迁移步骤](release-1.0.0.md#从-0x-迁移)，不要直接更新。

## 首次安装

准备好 Git 和 [Pi](https://pi.dev)。项目测试使用 Pi 1.12.0，该版本需要 Node.js 22.19.0 或更高版本。下面的 shell 命令在终端运行，斜杠命令在 Pi 内输入。

```bash
pi --version
pi install git:github.com/zidou-kiyn/pi-preset
```

重启 Pi，输入 `/pi-preset`。面板顶部显示同步状态。选择「同步预设」，检查插件清单和变更计划，确认后重启。按 Esc 返回；没有确认界面时，同步只显示计划。

| 面板操作 | 什么时候用 | 会发生什么 |
| :--- | :--- | :--- |
| 同步预设 | 首次安装、更新或移动安装目录后 | 预览插件、终端和浏览器配置差异 |
| 替换模型配置 | 想改用[内置模板](models.md) | 整体替换 `models.json`，另选默认模型 |
| 字体配置 | 状态栏图标显示为方框 | 向当前模型发送[字体配置请求](#字体) |
| 语言 | 切换预设界面和默认 Git 文案 | 也可输入 `/pi-preset language zh`、`/pi-preset language en` 或 `/pi-preset language auto` |
| 环境健康检查 | 重启后验证 | `/pi-preset health` 只检查本地依赖、工具和配置文件，不读取凭据、不联网 |

## 同步会改什么

以下路径相对于 Pi 用户目录，默认是 `~/.pi/agent/`，可用 `PI_CODING_AGENT_DIR` 指定。完整配置见[同步清单](../src/manifest.ts)。

| 位置 | 同步行为 |
| :--- | :--- |
| `settings.json` | 根据确认结果更新 `packages`，合并下面三个终端设置 |
| `mcp.json` | 配置 `mcpServers.chrome-devtools`，保留其 `enabled` 和其他服务 |
| `extensions/vibrant-footer/` | 如果存在，移入 `extensions-disabled/`，避免重复加载 |
| 个人配置权限 | 在 Linux 和 macOS 上收紧用户目录、敏感配置及其备份、`~/.termius` 的权限 |

```json
{
  "tuiMode": "fullscreen",
  "fullscreenWheelScrollLines": "auto",
  "fullscreenCopyOnSelect": false
}
```

全屏模式自适应滚轮速度。选中文本不会覆盖剪贴板，默认按 <kbd>Ctrl</kbd> + <kbd>X</kbd> 复制。同步不改主题、默认模型、全局推理档位或 `AGENTS.md`。配置一致时再次同步不会重写文件。

Chrome 通过本地 [启动脚本](../scripts/chrome-devtools.mjs) 的绝对路径运行，关闭使用统计、CrUX 查询和更新检查。移动安装目录后请重新同步。浏览器和 SSH 的连接验证见 [MCP 指南](mcp.md)。

权限收紧只移除组和其他用户的权限，目录上限为 `0700`，`auth.json`、`models.json`、`mcp.json` 等敏感文件上限为 `0600`。跳过符号链接和不属于当前用户的路径。

### 插件去留与恢复

**勾选表示保留。** 独立安装的插件默认勾选。重复提供同一工具的插件会单列原因，需要确认。清单本身不写文件，下一步计划中的 `- remove` 才是待移除项。

- 同一来源的不同版本或对象写法按包身份合并。预设不会移除自身，也不会把刚加入的插件当成你取消勾选的项。
- 移除前单独备份 `settings.json.preset-bak-<UUID>`。然后调用 `pi remove`：npm 包会卸载，受管 Git 副本会删除，本地路径只移除配置项。卸载失败时仍可能清除配置项，请根据结果检查残留文件。
- 要恢复，先退出 Pi，对比备份，只还原需要的配置。缺少的包用 `pi install <source>` 重装。**配置备份不包含插件目录中的个人修改。**

> [!IMPORTANT]
> 移除插件后先重启 Pi，再使用 `/config` 或安装其他包。旧会话可能把内存里的旧清单写回磁盘。如果条目重新出现，请重新同步并重启。

## 更新已安装的 1.x

以下命令适用于未指定 `@ref` 的 Git 安装，跟随默认分支，**不锁定在 1.0.0**。先用 `pi list` 核对来源。

```bash
pi update git:github.com/zidou-kiyn/pi-preset
```

重启 Pi，查看 `/pi-preset` 的版本和同步状态。有差异时按需同步，最后运行 `/pi-preset health`。仅重新加载扩展可以用 `/reload`，但会结束后台任务，且不能替代配置变更后的重启。

## 字体

状态栏使用 Nerd Fonts v3 图标。若已有兼容字体，可跳过。

推荐 [Maple Mono Normal NF CN v8.0-beta.3](https://github.com/subframe7536/maple-font/releases/tag/v8.0-beta.3) 的 `MapleMonoNormal-NF-CN-unhinted.zip`。手动安装后，在终端里选择 **Maple Mono Normal NF CN**，注意名称中的 `Normal`。

也可在模型可用后选择面板里的字体配置项。它会发送[完整请求](../src/font-prompt.ts)，请模型检查字体、按需为当前用户安装、备份并修改终端配置，再报告验证结果。正在运行任务时请求会排队。通过 SSH 使用 Pi 时，字体应装在**显示终端的机器**上。

## 环境变量

启动 Pi 前在终端设置。语言优先级为环境变量 → 面板选择 → 系统语言。预设语言不改变 Pi 原生界面或第三方扩展。

| 变量 | 默认值 | 用途 |
| :--- | :--- | :--- |
| `PI_PRESET_LANG` | 跟随设置 | `zh` 或 `en`，覆盖菜单选择 |
| `PI_PRESET_FOOTER_LABELS` | 关闭 | `1` 显示状态栏文字标签 |
| `PI_PRESET_EDIT_LINES` | `16` | 折叠时的编辑行数；`off` 取消限制 |
| `PI_PRESET_BG_CHECK` | `300` 秒 | 未指定预计时长时的首次进度检查；`off` 停用 |
| `PI_PRESET_WORKING_STYLE` | 开启 | `off` 关闭协作与 Git 文案语言提示 |
| `PI_PRESET_SECRET_REDACT` | 按本地设置 | `off` 对本进程关闭[工具输出脱敏](extensions.md#工具输出脱敏) |
| `PI_CACHE_RETENTION` | `long` | 请求较长的提示缓存保留时间 |
| `PI_PRESET_KEEPWARM` | 开启 | `off` 关闭空闲刷新，避免额外请求 |
| `PI_PRESET_KEEPWARM_MAX_IDLE` | 不限 | 最长空闲刷新时间，例如 `3h` |
| `PI_PRESET_KEEPWARM_MAX_WARMS` | `7` | 连续空闲时的刷新次数上限；`off` 表示不限次数 |

## 常见问题

| 现象 | 先检查 |
| :--- | :--- |
| 启动时报工具名冲突 | 用 `pi list` 对照[内置组件](../vendor/UPSTREAM.json)，备份后仅移除确认重复的独立安装 |
| 同名技能覆盖了内置版本 | 检查 `~/.agents/skills` 和 Pi 的 `skills/`，特别是 `grill-me`、`grilling`；可用 [技能库导入](skills-store.md#安装与导入) 统一管理 |
| FFF 原生库标有 `!` | 检查是否漏装当前平台的可选依赖，尤其是跨平台复制的安装目录 |
| 本地检查通过，浏览器仍不可用 | 打开 `/mcp` 检查服务是否启用，再实际打开测试页；健康检查不会启动 Chrome |
| 模型无法连接 | 检查[地址、环境变量和兼容参数](models.md#连接排错)，不要把密钥贴进对话 |
