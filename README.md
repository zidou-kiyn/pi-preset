<h1 align="center">
  <img src="docs/assets/banner.svg" alt="pi-preset · Pi 开发工具集" width="100%">
</h1>

<p align="center">
  <strong>在 <a href="https://pi.dev">Pi</a> 的原生会话里查看上下文、讨论方案、按轮次恢复文件。</strong><br>
  <a href="#快速开始">快速开始</a> ·
  <a href="#常用操作">常用操作</a> ·
  <a href="#文档导航">文档导航</a> ·
  <a href="docs/release-1.0.0.md">1.0.0 发布说明</a> ·
  <a href="LICENSE">MIT</a>
</p>

## 快速开始

安装 [Pi](https://pi.dev) 和 Git 后，在终端运行：

```bash
pi install git:github.com/zidou-kiyn/pi-preset
```

1. **重启 Pi**，输入 `/pi-preset`，选择「同步预设」。
2. **检查差异**。独立安装的插件默认保留。确认要应用的插件、全屏终端和 Chrome DevTools MCP 配置后，再次重启 Pi。
3. **检查环境**。输入 `/pi-preset health`，查看标有 `!` 的项目。检查只看本地文件和工具注册，不测试真实连接。

同步预设不会替换现有模型。需要配置模型时，可使用[模型模板](docs/models.md)，自行提供服务地址和密钥。**应用模板会整体替换 `models.json`。**

### 试试第一个任务

在自己的项目里输入：

> 找出这个项目的命令行入口，沿着调用链解释参数在哪里解析。给出文件路径和行号，先不要改代码。

想先讨论设计，可以直接指定技能：

```text
/skill:grill-me 给命令行工具加一个预览模式，哪些操作绝不能在预览时发生？
```

输入 `/skill:` 查看全部 [27 个内置开发技能](docs/skills-zh.md)。

## 常用操作

以下命令适用于默认安装，在 Pi 中输入。

| 想做什么 | 入口 | 使用提示 |
| :--- | :--- | :--- |
| 检查或撤回修改 | `/diff` · `/checkpoint` · `/undo` · `/redo` | 先看差异，再按会话轮次恢复本地文件 |
| 管理长会话 | `/context` · `/compact` · `/keepwarm` | 查看占用、压缩上下文、调整缓存刷新上限 |
| 切换模型 | `/model` · `/thinking` | 新建 `/new` 会话时沿用当前模型和推理档位 |
| 指定开发方法 | `/skill:tdd` · `/skill:code-review` | 在命令后写明需求和范围 |
| 验证页面 | `/mcp` | 查看浏览器连接，检查交互、请求和性能 |
| 访问远程主机 | `/termius` | 按需安装、登录，逐台设置线路与权限 |

> [!TIP]
> `/pi-preset language zh` 和 `en` 切换预设界面语言，默认 `auto` 跟随系统。回复和 Git 文案偏好写入[个人或项目 AGENTS.md](docs/agent-guidance.md#配置个人与项目偏好)。

## 文档导航

| 使用阶段 | 指南 |
| :--- | :--- |
| 安装与配置 | [同步、更新与排错](docs/setup.md) · [模型与推理档位](docs/models.md) · [环境变量](docs/setup.md#环境变量) |
| 日常开发 | [工具与状态栏](docs/extensions.md) · [开发技能速查](docs/skills-zh.md) · [技能配置](docs/skills-store.md) |
| 上下文 | [插件用量与提示原文](bench/reports/context.md) · [压缩与后台记忆](docs/extensions.md#压缩与切换模型) |
| 外部服务 | [浏览器](docs/mcp.md#浏览器) · [SSH 与主机权限](docs/mcp.md#首次连接-ssh) · [Termius 设计](docs/termius-design.md) |
| 开发维护 | [本地开发与测试](docs/development.md) · [上游巡检与本地自检](docs/development.md#上游维护) · [助手指令设计](docs/agent-guidance.md) · [评测方法](bench/README.md) |

**权限边界** · Pi 和扩展以启动账号的权限运行。[联网检索](docs/extensions.md#联网检索)会把查询发给外部服务，后台记忆默认关闭。文件快照不能撤销推送或远端操作；[工具输出脱敏](docs/extensions.md#工具输出脱敏)不保护你手动输入的内容。请勿在对话中粘贴密钥。对不可信项目，使用隔离的低权限环境。

**许可** · 本项目采用 [MIT](LICENSE)。第三方组件保留各自许可，见[组件来源](vendor/UPSTREAM.json)和 [Matt Pocock 技能许可](skills-store/mattpocock/LICENSE)。
