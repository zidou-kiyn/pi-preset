<h1 align="center">
  <img src="docs/assets/banner.svg" alt="pi-preset · Pi 开发工具集" width="100%">
</h1>

<p align="center">
  <strong>在 <a href="https://pi.dev">Pi</a> 的原生会话里检索代码、运行后台任务、按轮次恢复文件。</strong><br>
  <a href="docs/release-1.0.0.md">1.0.0 发布说明</a> ·
  <a href="#快速开始">快速开始</a> ·
  <a href="#常用操作">常用操作</a> ·
  <a href="#文档导航">文档导航</a> ·
  <a href="LICENSE">MIT</a>
</p>

> [!WARNING]
> **从 0.x 升级？** 1.0.0 启用了新的 Git 历史。先在仓库外备份个人配置和插件内的修改，再按[迁移指南](docs/release-1.0.0.md#从-0x-迁移)重装。不要直接更新或合并旧历史。

## 快速开始

已安装 [Pi](https://pi.dev) 和 Git？在**终端**执行以下命令。项目以 Pi 1.12.0 为测试基线。

```bash
pi install git:github.com/zidou-kiyn/pi-preset
```

1. **重启 Pi**，输入 `/pi-preset`，选择「同步预设」。
2. **检查差异**。独立安装的插件默认保留。确认要应用的插件、全屏终端和 Chrome DevTools MCP 配置后，再次重启 Pi。
3. **检查环境**。输入 `/pi-preset health`，查看标有 `!` 的项目。检查只看本地文件和工具注册，不测试真实连接。

已有可用模型就可以开始了。没有模型？可选用[模型模板](docs/models.md)，自行提供服务地址和密钥。**同步预设不会替换 `models.json`，应用模板才会。**

### 试试第一个任务

在自己的项目里输入：

> 找出这个项目的命令行入口，沿着调用链解释参数在哪里解析。给出文件路径和行号，先不要改代码。

想先讨论设计，可以直接指定技能：

```text
/skill:grill-me 给命令行工具加一个预览模式，哪些操作绝不能在预览时发生？
```

## 常用操作

以 `/` 开头的是你在 Pi 里输入的命令。其余是模型按需调用的工具，直接描述目标即可。

| 想做什么 | 入口 | 使用提示 |
| :--- | :--- | :--- |
| 定位实现 | `fffind` · `ffgrep` | 按路径找文件，按符号找定义 |
| 跟进长任务 | `/bg` · `/bg-list` · `jobs` | 前台命令默认等待 120 秒，超时转后台继续运行 |
| 分解工作 | `todo` · `agent_bg` | 跟踪依赖，让子代理独立调查 |
| 检查或撤回修改 | `/diff` · `/checkpoint` · `/undo` · `/redo` | 先看差异，再按会话轮次恢复本地文件 |
| 管理长会话 | `/context` · `/compact` · `/keepwarm` | 查看占用、压缩上下文、调整缓存刷新上限 |
| 切换模型 | `/model` · `/thinking` | 新建 `/new` 会话时沿用当前模型和推理档位 |
| 选择开发方法 | `/skills` | 管理 28 个内置技能及自行安装的技能 |
| 验证页面 | `/mcp` | 查看浏览器连接，检查交互、请求和性能 |
| 访问远程主机 | `/termius` | 按需安装、登录，逐台设置线路与权限 |

> [!TIP]
> 用 `/pi-preset language zh` 切换预设界面和默认 Git 文案语言。`en` 选英文，`auto` 跟随系统。对话仍跟随用户，Pi 原生界面和第三方扩展不变。

## 文档导航

| 使用阶段 | 指南 |
| :--- | :--- |
| 安装与配置 | [同步、更新与排错](docs/setup.md) · [模型与推理档位](docs/models.md) · [环境变量](docs/setup.md#环境变量) |
| 日常开发 | [工具与状态栏](docs/extensions.md) · [开发技能速查](docs/skills-zh.md) · [管理技能库](docs/skills-store.md) |
| 外部服务 | [浏览器](docs/mcp.md#浏览器) · [SSH 与主机权限](docs/mcp.md#首次连接-ssh) · [Termius 设计](docs/termius-design.md) |
| 开发维护 | [本地开发与测试](docs/development.md) · [助手指令设计](docs/agent-guidance.md) · [评测方法](bench/README.md) |

**权限边界** · Pi 和扩展以启动账号的权限运行。文件快照不能撤销推送或远端操作；[工具输出脱敏](docs/extensions.md#工具输出脱敏)不保护你手动输入的内容。请勿在对话中粘贴密钥。对不可信项目，使用隔离的低权限环境。

**许可** · 本项目采用 [MIT](LICENSE)。第三方组件保留各自许可，见[组件来源](vendor/UPSTREAM.json)和 [Matt Pocock 技能许可](skills-store/mattpocock/LICENSE)。
