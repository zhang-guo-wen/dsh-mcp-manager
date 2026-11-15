---
description: "在 DeepSeek Harness 中管理 MCP：按需加载、过滤工具，启动时不加载任何 MCP 服务"
kind: "plugin-readme"
---

# @guowenzhang/dsh-mcp-manager

[English](<README.en.md>)

## 背景

**最好用的 MCP 管理插件。**

DeepSeek Harness 添加 MCP 不够方便；配置多了以后默认全部加载，工具定义很快占满上下文。这个插件把 MCP 的新增、编辑、开关、按需加载和工具过滤都放进设置页。

## 截图

**服务器**：一个列表管全部 MCP，逐行开关。

![MCP 管理页的服务器列表](<docs/images/mcp-servers.png>)

**设置**：加载方式、工具检索、一次列出的内容量。

![MCP 管理页的设置页签](<docs/images/mcp-optimize.png>)

## 安装

```sh
npx @deepseek-ai/dsh plugin --profile web add @guowenzhang/dsh-mcp-manager
```

装完重启宿主，打开 **设置 → MCP 管理** 添加服务器。

## 特点

1. **启动不加载 MCP 服务**：宿主启动时一个 MCP 进程都不起，启动延迟不随 MCP 数量增长。
2. **按需加载**：会话里用到哪台才加载哪台，1000 个 MCP 服务只加载 1 个。
3. **过滤工具**：只把常用的几个工具交给模型，超大的 MCP 服务也不会灌满上下文。
4. **更多优化**：工具检索、分页、只列名称、隐藏破坏性工具、工具目录缓存，见设置页面。
