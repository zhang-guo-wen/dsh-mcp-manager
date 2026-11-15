---
description: "Manage MCP servers in DeepSeek Harness: load on demand, filter tools, start no MCP process at boot"
kind: "plugin-readme"
---

# @guowenzhang/dsh-mcp-manager

English | [中文](<README.md>)

## Background

**The best MCP manager for DeepSeek Harness.**

Adding MCP servers to DeepSeek Harness is inconvenient, and loading every configured server by default fills the context with tool definitions. This plugin puts adding, editing, switching, on-demand loading and tool filtering into the settings page.

## Screenshots

**Servers**: one roster for every MCP server, with a switch per row.

![MCP management, Servers tab](<docs/images/mcp-servers.png>)

**Settings**: loading mode, tool search, and how much of a tool list one call returns.

![MCP management, Settings tab](<docs/images/mcp-optimize.png>)

## Install

```sh
npx @deepseek-ai/dsh plugin --profile web add @guowenzhang/dsh-mcp-manager
```

Restart the host, then open **Settings → MCP management** to add servers.

## Features

1. **No MCP process at start-up**: the host starts none, so start-up latency does not grow with the number of servers.
2. **On-demand loading**: a server is loaded when a session uses it; 1000 configured servers still load one.
3. **Tool filtering**: only the tools you pick reach the model, so an oversized server cannot flood the context.
4. **More**: tool search, paging, names only, hiding destructive tools, and a tool catalogue cache — see the settings tab.
