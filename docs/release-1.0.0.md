# pi-preset 1.0.0

[pi-preset](../README.md)　/　[安装与同步](setup.md) · [模型配置](models.md) · [开发技能](skills-zh.md)

这是 pi-preset 的首个版本。安装一个扩展包，就能在 Pi 会话中搜索代码、讨论方案、跟踪任务和恢复文件。

```bash
pi install git:github.com/zidou-kiyn/pi-preset
```

重启 Pi，输入 `/pi-preset`，选择「同步预设」。确认配置后再次重启，运行 `/pi-preset health` 检查本地环境。同步默认保留独立插件，不替换模型配置。

## 可以做什么

- **阅读代码**：用 FFF 搜索文件和符号，调用子代理并行调查不同模块。
- **讨论方案**：用 `/skill:grill-me` 逐项澄清需求，用 Todo 跟踪执行进度。
- **检查改动**：用 `/diff` 查看差异，用 `/undo` 和 `/redo` 按会话轮次恢复本地文件。
- **管理长会话**：用 `/context` 查看上下文占用，用 `/compact` 压缩内容。后台记忆默认关闭。
- **连接外部服务**：按需配置[联网检索](extensions.md#联网检索)、[浏览器与 SSH](mcp.md)。

测试基线为 Pi 1.12.0。健康检查不验证外部服务连接。
